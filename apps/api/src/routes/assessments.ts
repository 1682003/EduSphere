import { Router, Response } from "express";
import { z } from "zod";
import { AttemptStatus, CourseStatus, UserRole } from "@prisma/client";
import { prisma } from "../services/prisma";
import { authenticate, authorize, AuthRequest } from "../middleware/auth";

const router = Router();

const questionSchema = z.object({
  prompt: z.string().trim().min(3).max(5000),
  options: z.array(z.string().max(1000)).min(2).max(10),
  correctAnswer: z.union([z.string(), z.array(z.string())]),
  points: z.number().positive().max(1000).default(1),
  position: z.number().int().min(1)
});

const assessmentSchema = z.object({
  title: z.string().trim().min(3).max(150),
  passingScore: z.number().min(0).max(100).default(60),
  maxAttempts: z.number().int().min(1).max(20).default(3),
  timeLimitMins: z.number().int().min(1).max(600).nullable().optional(),
  questions: z.array(questionSchema).min(1).max(100)
});

function sameAnswer(a: unknown, b: unknown): boolean {
  const normalize = (v: unknown): string => {
    if (Array.isArray(v)) {
      return JSON.stringify(v.map(x => normalize(x)).sort());
    }
    if (v && typeof v === "object") {
      const obj = v as Record<string, unknown>;
      return JSON.stringify(
        Object.keys(obj).sort().reduce((acc, key) => {
          acc[key] = obj[key];
          return acc;
        }, {} as Record<string, unknown>)
      );
    }
    return JSON.stringify(v);
  };
  return normalize(a) === normalize(b);
}

async function ownsCourse(courseId: string, userId: string, role: UserRole) {
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    select: { instructorId: true }
  });
  return !!course && (
    role === UserRole.ADMIN || course.instructorId === userId
  );
}

router.post(
  "/courses/:courseId/assessments",
  authenticate,
  authorize(UserRole.INSTRUCTOR, UserRole.COURSE_AUTHOR, UserRole.ADMIN),
  async (req: AuthRequest, res: Response) => {
    const courseId = String(req.params.courseId);

    if (!(await ownsCourse(courseId, req.user!.id, req.user!.role))) {
      return res.status(404).json({ error: "Course not found or access denied" });
    }

    const parsed = assessmentSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "Invalid assessment",
        details: parsed.error.flatten()
      });
    }

    const positions = parsed.data.questions.map(q => q.position);
    if (new Set(positions).size !== positions.length) {
      return res.status(400).json({ error: "Question positions must be unique" });
    }

    const assessment = await prisma.assessment.create({
      data: {
        courseId,
        title: parsed.data.title,
        passingScore: parsed.data.passingScore,
        maxAttempts: parsed.data.maxAttempts,
        timeLimitMins: parsed.data.timeLimitMins ?? null,
        questions: {
          create: parsed.data.questions.map(q => ({
            prompt: q.prompt,
            options: q.options,
            correctAnswer: q.correctAnswer,
            points: q.points,
            position: q.position
          }))
        }
      },
      include: {
        questions: {
          select: { id: true, prompt: true, options: true, points: true, position: true }
        }
      }
    });

    return res.status(201).json({ assessment });
  }
);

router.patch(
  "/:assessmentId/publish",
  authenticate,
  authorize(UserRole.INSTRUCTOR, UserRole.COURSE_AUTHOR, UserRole.ADMIN),
  async (req: AuthRequest, res: Response) => {
    const assessmentId = String(req.params.assessmentId);
    const assessment = await prisma.assessment.findUnique({
      where: { id: assessmentId },
      include: { questions: true }
    });

    if (!assessment) return res.status(404).json({ error: "Assessment not found" });

    if (!(await ownsCourse(assessment.courseId, req.user!.id, req.user!.role))) {
      return res.status(403).json({ error: "Access denied" });
    }

    if (!assessment.questions.length) {
      return res.status(400).json({ error: "Add questions before publishing" });
    }

    await prisma.assessment.update({
      where: { id: assessmentId },
      data: { isPublished: true }
    });

    return res.json({ message: "Assessment published" });
  }
);

router.get(
  "/courses/:courseId/assessments",
  authenticate,
  async (req: AuthRequest, res: Response) => {
    const courseId = String(req.params.courseId);

    const enrollment = await prisma.enrollment.findUnique({
      where: {
        userId_courseId: { userId: req.user!.id, courseId }
      }
    });

    const owner = await ownsCourse(courseId, req.user!.id, req.user!.role);

    if (!owner && (!enrollment || enrollment.status !== "ACTIVE")) {
      return res.status(403).json({ error: "Active enrollment required" });
    }

    const assessments = await prisma.assessment.findMany({
      where: { courseId, isPublished: true },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        title: true,
        version: true,
        passingScore: true,
        maxAttempts: true,
        timeLimitMins: true,
        _count: { select: { questions: true } }
      }
    });

    return res.json({ data: assessments });
  }
);

router.get(
  "/:assessmentId",
  authenticate,
  async (req: AuthRequest, res: Response) => {
    const assessmentId = String(req.params.assessmentId);
    const assessment = await prisma.assessment.findUnique({
      where: { id: assessmentId },
      include: {
        course: { select: { id: true, instructorId: true } },
        questions: {
          orderBy: { position: "asc" },
          select: {
            id: true,
            prompt: true,
            options: true,
            points: true,
            position: true
          }
        }
      }
    });

    if (!assessment || !assessment.isPublished) {
      return res.status(404).json({ error: "Published assessment not found" });
    }

    const owner = req.user!.role === UserRole.ADMIN ||
      assessment.course.instructorId === req.user!.id;

    const enrollment = await prisma.enrollment.findUnique({
      where: {
        userId_courseId: {
          userId: req.user!.id,
          courseId: assessment.courseId
        }
      }
    });

    if (!owner && (!enrollment || enrollment.status !== "ACTIVE")) {
      return res.status(403).json({ error: "Active enrollment required" });
    }

    const { course, ...safeAssessment } = assessment;
    return res.json({ assessment: safeAssessment });
  }
);

router.post(
  "/:assessmentId/attempts",
  authenticate,
  authorize(UserRole.LEARNER),
  async (req: AuthRequest, res: Response) => {
    const assessmentId = String(req.params.assessmentId);

    const assessment = await prisma.assessment.findUnique({
      where: { id: assessmentId }
    });

    if (!assessment || !assessment.isPublished) {
      return res.status(404).json({ error: "Published assessment not found" });
    }

    const enrollment = await prisma.enrollment.findUnique({
      where: {
        userId_courseId: {
          userId: req.user!.id,
          courseId: assessment.courseId
        }
      }
    });

    if (!enrollment || enrollment.status !== "ACTIVE") {
      return res.status(403).json({ error: "Active enrollment required" });
    }

    let attempt = null;

    // Serializable isolation prevents concurrent requests from
    // exceeding the configured maximum attempt count.
    for (let retry = 0; retry < 3; retry++) {
      try {
        attempt = await prisma.$transaction(async tx => {
          const previousAttempts = await tx.attempt.count({
            where: {
              userId: req.user!.id,
              assessmentId
            }
          });

          if (previousAttempts >= assessment.maxAttempts) {
            return null;
          }

          return tx.attempt.create({
            data: {
              userId: req.user!.id,
              assessmentId
            }
          });
        }, {
          isolationLevel: "Serializable"
        });

        break;
      } catch (error: any) {
        if (error?.code === "P2034" && retry < 2) {
          continue;
        }
        throw error;
      }
    }

    if (!attempt) {
      return res.status(409).json({
        error: "Maximum attempts reached"
      });
    }

    return res.status(201).json({ attempt });
  }
);

router.post(
  "/attempts/:attemptId/submit",
  authenticate,
  authorize(UserRole.LEARNER),
  async (req: AuthRequest, res: Response) => {
    const attemptId = String(req.params.attemptId);

    const parsed = z.object({
      answers: z.array(z.object({
        questionId: z.string().min(1),
        answer: z.unknown()
      })).max(100)
    }).safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid answer payload" });
    }

    const attempt = await prisma.attempt.findUnique({
      where: { id: attemptId },
      include: {
        assessment: { include: { questions: true } }
      }
    });

    if (!attempt || attempt.userId !== req.user!.id) {
      return res.status(404).json({ error: "Attempt not found" });
    }

    if (attempt.status !== AttemptStatus.IN_PROGRESS) {
      return res.status(409).json({ error: "Attempt already submitted" });
    }

    if (
      attempt.assessment.timeLimitMins &&
      Date.now() > attempt.startedAt.getTime() +
        attempt.assessment.timeLimitMins * 60_000
    ) {
      await prisma.attempt.updateMany({
        where: {
          id: attemptId,
          userId: req.user!.id,
          status: AttemptStatus.IN_PROGRESS
        },
        data: {
          status: AttemptStatus.EXPIRED,
          submittedAt: new Date()
        }
      });

      return res.status(409).json({ error: "Assessment time limit exceeded" });
    }

    const questionMap = new Map(
      attempt.assessment.questions.map(q => [q.id, q])
    );

    const submittedIds = parsed.data.answers.map(a => a.questionId);
    if (new Set(submittedIds).size !== submittedIds.length) {
      return res.status(400).json({ error: "Duplicate question answers" });
    }

    if (parsed.data.answers.some(a => !questionMap.has(a.questionId))) {
      return res.status(400).json({ error: "Invalid question in submission" });
    }

    let earned = 0;
    let possible = 0;

    const answerRows = parsed.data.answers.map(item => {
      const question = questionMap.get(item.questionId)!;
      const correct = sameAnswer(item.answer, question.correctAnswer);
      possible += question.points;
      if (correct) earned += question.points;

      return {
        attemptId,
        questionId: question.id,
        answer: item.answer as any,
        isCorrect: correct,
        pointsEarned: correct ? question.points : 0
      };
    });

    for (const question of attempt.assessment.questions) {
      if (!submittedIds.includes(question.id)) possible += question.points;
    }

    const score = possible > 0 ? (earned / possible) * 100 : 0;

    try {
      await prisma.$transaction(async tx => {
        const updated = await tx.attempt.updateMany({
          where: {
            id: attemptId,
            userId: req.user!.id,
            status: AttemptStatus.IN_PROGRESS
          },
          data: {
            status: AttemptStatus.GRADED,
            score,
            submittedAt: new Date()
          }
        });

        if (updated.count !== 1) {
          throw new Error("ATTEMPT_ALREADY_SUBMITTED");
        }

        await tx.attemptAnswer.createMany({ data: answerRows });
      });
    } catch (error) {
      if (error instanceof Error &&
          error.message === "ATTEMPT_ALREADY_SUBMITTED") {
        return res.status(409).json({
          error: "Attempt was already submitted"
        });
      }

      throw error;
    }

    return res.json({
      message: "Assessment graded",
      result: {
        attemptId,
        score: Number(score.toFixed(2)),
        passingScore: attempt.assessment.passingScore,
        passed: score >= attempt.assessment.passingScore,
        totalQuestions: attempt.assessment.questions.length,
        answeredQuestions: parsed.data.answers.length
      }
    });
  }
);

router.get(
  "/attempts/:attemptId/result",
  authenticate,
  async (req: AuthRequest, res: Response) => {
    const attempt = await prisma.attempt.findUnique({
      where: { id: String(req.params.attemptId) },
      include: {
        assessment: { select: { title: true, passingScore: true } },
        answers: {
          include: {
            question: {
              select: { prompt: true, options: true }
            }
          }
        }
      }
    });

    if (!attempt || (
      attempt.userId !== req.user!.id &&
      req.user!.role !== UserRole.ADMIN
    )) {
      return res.status(404).json({ error: "Attempt not found" });
    }

    return res.json({
      result: {
        id: attempt.id,
        status: attempt.status,
        score: attempt.score,
        passed: attempt.score !== null &&
          attempt.score >= attempt.assessment.passingScore,
        assessment: attempt.assessment,
        answers: attempt.answers
      }
    });
  }
);

export default router;

