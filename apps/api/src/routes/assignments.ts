import { Router, Response } from "express";
import { z } from "zod";
import { UserRole, SubmissionStatus } from "@prisma/client";
import { prisma } from "../services/prisma";
import { authenticate, authorize, AuthRequest } from "../middleware/auth";

const router = Router();

async function ownsCourse(courseId: string, userId: string, role: UserRole) {
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    select: { instructorId: true }
  });

  return !!course && (
    role === UserRole.ADMIN || course.instructorId === userId
  );
}

const createSchema = z.object({
  title: z.string().trim().min(3).max(150),
  description: z.string().trim().min(5).max(10000),
  dueAt: z.string().datetime().nullable().optional(),
  maxScore: z.number().positive().max(10000).default(100),
  rubricCriteria: z.array(z.object({
    title: z.string().trim().min(2).max(150),
    description: z.string().max(2000).default(""),
    maxPoints: z.number().positive().max(1000),
    position: z.number().int().min(1)
  })).max(30).default([])
});

router.post(
  "/courses/:courseId",
  authenticate,
  authorize(UserRole.INSTRUCTOR, UserRole.COURSE_AUTHOR, UserRole.ADMIN),
  async (req: AuthRequest, res: Response) => {
    const courseId = String(req.params.courseId);

    if (!(await ownsCourse(courseId, req.user!.id, req.user!.role))) {
      return res.status(404).json({ error: "Course not found or access denied" });
    }

    const parsed = createSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        error: "Invalid assignment data",
        details: parsed.error.flatten()
      });
    }

    const positions = parsed.data.rubricCriteria.map(x => x.position);

    if (new Set(positions).size !== positions.length) {
      return res.status(400).json({ error: "Rubric positions must be unique" });
    }

    const rubricTotal = parsed.data.rubricCriteria.reduce(
      (sum, item) => sum + item.maxPoints, 0
    );

    if (rubricTotal > parsed.data.maxScore) {
      return res.status(400).json({
        error: "Total rubric points cannot exceed assignment maximum score"
      });
    }

    const assignment = await prisma.assignment.create({
      data: {
        courseId,
        title: parsed.data.title,
        description: parsed.data.description,
        dueAt: parsed.data.dueAt ? new Date(parsed.data.dueAt) : null,
        maxScore: parsed.data.maxScore,
        rubricCriteria: {
          create: parsed.data.rubricCriteria
        }
      },
      include: {
        rubricCriteria: { orderBy: { position: "asc" } }
      }
    });

    return res.status(201).json({ assignment });
  }
);

router.get(
  "/courses/:courseId",
  authenticate,
  async (req: AuthRequest, res: Response) => {
    const courseId = String(req.params.courseId);

    const owner = await ownsCourse(courseId, req.user!.id, req.user!.role);

    if (!owner) {
      const enrollment = await prisma.enrollment.findUnique({
        where: {
          userId_courseId: { userId: req.user!.id, courseId }
        }
      });

      if (!enrollment || enrollment.status !== "ACTIVE") {
        return res.status(403).json({ error: "Active enrollment required" });
      }
    }

    const assignments = await prisma.assignment.findMany({
      where: { courseId },
      orderBy: { dueAt: "asc" },
      include: {
        rubricCriteria: {
          orderBy: { position: "asc" }
        },
        _count: { select: { submissions: true } }
      }
    });

    return res.json({ data: assignments });
  }
);

router.post(
  "/:assignmentId/submit",
  authenticate,
  authorize(UserRole.LEARNER),
  async (req: AuthRequest, res: Response) => {
    const assignmentId = String(req.params.assignmentId);

    const parsed = z.object({
      content: z.string().trim().min(1).max(50000),
      fileUrl: z.string().url().nullable().optional()
    }).safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        error: "Invalid submission",
        details: parsed.error.flatten()
      });
    }

    const assignment = await prisma.assignment.findUnique({
      where: { id: assignmentId }
    });

    if (!assignment) {
      return res.status(404).json({ error: "Assignment not found" });
    }

    if (assignment.dueAt && new Date() > assignment.dueAt) {
      return res.status(409).json({ error: "Assignment deadline has passed" });
    }

    const enrollment = await prisma.enrollment.findUnique({
      where: {
        userId_courseId: {
          userId: req.user!.id,
          courseId: assignment.courseId
        }
      }
    });

    if (!enrollment || enrollment.status !== "ACTIVE") {
      return res.status(403).json({ error: "Active enrollment required" });
    }

    const existing = await prisma.assignmentSubmission.findUnique({
      where: {
        assignmentId_userId: {
          assignmentId,
          userId: req.user!.id
        }
      }
    });

    if (existing) {
      return res.status(409).json({
        error: "A submission already exists for this assignment",
        submissionId: existing.id
      });
    }

    let submission;

    try {
      submission = await prisma.assignmentSubmission.create({
        data: {
          assignmentId,
          userId: req.user!.id,
          content: parsed.data.content,
          fileUrl: parsed.data.fileUrl ?? null,
          status: SubmissionStatus.SUBMITTED
        }
      });
    } catch (error) {
      if (
        error &&
        typeof error === "object" &&
        "code" in error &&
        error.code === "P2002"
      ) {
        return res.status(409).json({
          error: "A submission already exists for this assignment"
        });
      }

      throw error;
    }

    return res.status(201).json({
      message: "Assignment submitted successfully",
      submission
    });
  }
);

router.get(
  "/my-submissions",
  authenticate,
  authorize(UserRole.LEARNER),
  async (req: AuthRequest, res: Response) => {
    const submissions = await prisma.assignmentSubmission.findMany({
      where: { userId: req.user!.id },
      orderBy: { submittedAt: "desc" },
      include: {
        assignment: {
          select: {
            id: true,
            title: true,
            maxScore: true,
            dueAt: true,
            course: { select: { id: true, title: true } },
            rubricCriteria: {
              orderBy: { position: "asc" }
            }
          }
        },
        rubricScores: {
          include: { criterion: true }
        }
      }
    });

    return res.json({ data: submissions });
  }
);

router.patch(
  "/submissions/:submissionId/grade",
  authenticate,
  authorize(UserRole.INSTRUCTOR, UserRole.COURSE_AUTHOR, UserRole.ADMIN),
  async (req: AuthRequest, res: Response) => {
    const submissionId = String(req.params.submissionId);

    const parsed = z.object({
      feedback: z.string().max(10000).default(""),
      score: z.number().min(0).optional(),
      criterionScores: z.array(z.object({
        criterionId: z.string().min(1),
        score: z.number().min(0),
        feedback: z.string().max(2000).default("")
      })).max(30).optional()
    }).safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        error: "Invalid grading data",
        details: parsed.error.flatten()
      });
    }

    const submission = await prisma.assignmentSubmission.findUnique({
      where: { id: submissionId },
      include: {
        assignment: {
          include: { rubricCriteria: true }
        }
      }
    });

    if (!submission) {
      return res.status(404).json({ error: "Submission not found" });
    }

    if (!(await ownsCourse(
      submission.assignment.courseId,
      req.user!.id,
      req.user!.role
    ))) {
      return res.status(403).json({ error: "Course grading access denied" });
    }

    const criteria = submission.assignment.rubricCriteria;
    let finalScore: number;

    if (criteria.length > 0) {
      const scores = parsed.data.criterionScores;

      if (!scores || scores.length !== criteria.length) {
        return res.status(400).json({
          error: "A score is required for every rubric criterion"
        });
      }

      const scoreIds = scores.map(s => s.criterionId);

      if (new Set(scoreIds).size !== scoreIds.length) {
        return res.status(400).json({ error: "Duplicate rubric criterion" });
      }

      for (const item of scores) {
        const criterion = criteria.find(c => c.id === item.criterionId);

        if (!criterion || item.score > criterion.maxPoints) {
          return res.status(400).json({
            error: "Invalid rubric criterion or score exceeds maximum"
          });
        }
      }

      const totalRubric = criteria.reduce((sum, c) => sum + c.maxPoints, 0);
      const earnedRubric = scores.reduce((sum, s) => sum + s.score, 0);

      finalScore = totalRubric > 0
        ? (earnedRubric / totalRubric) * submission.assignment.maxScore
        : 0;

      await prisma.$transaction(async tx => {
        await tx.rubricScore.deleteMany({
          where: { submissionId }
        });

        await tx.rubricScore.createMany({
          data: scores.map(item => ({
            submissionId,
            criterionId: item.criterionId,
            score: item.score,
            feedback: item.feedback
          }))
        });

        await tx.assignmentSubmission.update({
          where: { id: submissionId },
          data: {
            score: finalScore,
            feedback: parsed.data.feedback,
            status: SubmissionStatus.GRADED
          }
        });
      });
    } else {
      if (parsed.data.score === undefined ||
          parsed.data.score > submission.assignment.maxScore) {
        return res.status(400).json({
          error: "Provide a valid score within assignment maximum"
        });
      }

      finalScore = parsed.data.score;

      await prisma.assignmentSubmission.update({
        where: { id: submissionId },
        data: {
          score: finalScore,
          feedback: parsed.data.feedback,
          status: SubmissionStatus.GRADED
        }
      });
    }

    return res.json({
      message: "Submission graded successfully",
      score: Number(finalScore.toFixed(2)),
      maxScore: submission.assignment.maxScore,
      feedback: parsed.data.feedback
    });
  }
);

export default router;

