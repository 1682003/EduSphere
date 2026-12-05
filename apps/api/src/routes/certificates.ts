import { Router, Response } from "express";
import crypto from "crypto";
import { UserRole } from "@prisma/client";
import { prisma } from "../services/prisma";
import { authenticate, authorize, AuthRequest } from "../middleware/auth";

const router = Router();

async function checkEligibility(userId: string, courseId: string) {
  const enrollment = await prisma.enrollment.findUnique({
    where: {
      userId_courseId: { userId, courseId }
    }
  });

  if (!enrollment || enrollment.status === "CANCELLED") {
    return {
      eligible: false,
      reason: "Active course enrollment is required"
    };
  }

  const course = await prisma.course.findUnique({
    where: { id: courseId },
    include: {
      topics: {
        include: {
          lessons: {
            where: { isPublished: true },
            select: { id: true }
          }
        }
      },
      assessments: {
        where: { isPublished: true },
        select: { id: true }
      },
      assignments: {
        select: { id: true }
      }
    }
  });

  if (!course || course.status !== "PUBLISHED") {
    return { eligible: false, reason: "Published course not found" };
  }

  const lessonIds = course.topics.flatMap(t => t.lessons.map(l => l.id));

  if (lessonIds.length === 0) {
    return { eligible: false, reason: "Course has no published lessons" };
  }

  const completedLessons = await prisma.lessonProgress.count({
    where: {
      userId,
      lessonId: { in: lessonIds },
      status: "COMPLETED"
    }
  });

  if (completedLessons !== lessonIds.length) {
    return {
      eligible: false,
      reason: "Complete all published lessons first",
      completedLessons,
      totalLessons: lessonIds.length
    };
  }

  for (const assessment of course.assessments) {
    const passedAttempt = await prisma.attempt.findFirst({
      where: {
        userId,
        assessmentId: assessment.id,
        status: "GRADED",
        score: { not: null, gte: (
          await prisma.assessment.findUnique({
            where: { id: assessment.id },
            select: { passingScore: true }
          })
        )?.passingScore ?? 100 }
      }
    });

    if (!passedAttempt) {
      return {
        eligible: false,
        reason: "Pass all published assessments first"
      };
    }
  }

  for (const assignment of course.assignments) {
    const submission = await prisma.assignmentSubmission.findUnique({
      where: {
        assignmentId_userId: {
          assignmentId: assignment.id,
          userId
        }
      }
    });

    if (!submission || submission.status !== "GRADED") {
      return {
        eligible: false,
        reason: "Submit and receive grades for all assignments first"
      };
    }
  }

  return {
    eligible: true,
    completedLessons,
    totalLessons: lessonIds.length,
    completedAssessments: course.assessments.length,
    completedAssignments: course.assignments.length
  };
}

router.get(
  "/courses/:courseId/eligibility",
  authenticate,
  authorize(UserRole.LEARNER),
  async (req: AuthRequest, res: Response) => {
    const result = await checkEligibility(
      req.user!.id,
      String(req.params.courseId)
    );

    return res.json(result);
  }
);

router.post(
  "/courses/:courseId/issue",
  authenticate,
  authorize(UserRole.LEARNER),
  async (req: AuthRequest, res: Response) => {
    const courseId = String(req.params.courseId);
    const eligibility = await checkEligibility(req.user!.id, courseId);

    if (!eligibility.eligible) {
      return res.status(409).json({
        error: "Certificate eligibility requirements not met",
        eligibility
      });
    }

    const existing = await prisma.certificate.findUnique({
      where: {
        userId_courseId: {
          userId: req.user!.id,
          courseId
        }
      },
      include: {
        course: { select: { title: true } }
      }
    });

    if (existing) {
      return res.json({
        message: "Certificate already issued",
        certificate: existing
      });
    }

    let certificate;

    try {
      certificate = await prisma.certificate.create({
        data: {
          userId: req.user!.id,
          courseId,
          certificateCode: `EDU-${crypto.randomUUID().toUpperCase()}`
        },
        include: {
          course: { select: { title: true } },
          user: { select: { name: true } }
        }
      });
    } catch (error: any) {
      // Another concurrent request may have issued the same certificate.
      if (error?.code !== "P2002") {
        throw error;
      }

      certificate = await prisma.certificate.findUnique({
        where: {
          userId_courseId: {
            userId: req.user!.id,
            courseId
          }
        },
        include: {
          course: { select: { title: true } },
          user: { select: { name: true } }
        }
      });

      if (!certificate) {
        throw error;
      }

      return res.json({
        message: "Certificate already issued",
        certificate
      });
    }
    return res.status(201).json({
      message: "Certificate issued successfully",
      certificate
    });
  }
);

router.get(
  "/my",
  authenticate,
  async (req: AuthRequest, res: Response) => {
    const certificates = await prisma.certificate.findMany({
      where: {
        userId: req.user!.id
      },
      orderBy: { issuedAt: "desc" },
      include: {
        course: { select: { id: true, title: true } }
      }
    });

    return res.json({ data: certificates });
  }
);

router.get(
  "/verify/:code",
  async (req, res) => {
    const certificate = await prisma.certificate.findUnique({
      where: {
        certificateCode: String(req.params.code)
      },
      select: {
        certificateCode: true,
        issuedAt: true,
        user: { select: { name: true } },
        course: { select: { title: true } }
      }
    });

    if (!certificate) {
      return res.status(404).json({
        valid: false,
        error: "Certificate not found"
      });
    }

    return res.json({
      valid: true,
      certificate
    });
  }
);

export default router;
