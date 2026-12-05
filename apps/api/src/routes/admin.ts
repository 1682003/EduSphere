import { Router, Response } from "express";
import { UserRole, CourseStatus } from "@prisma/client";
import { prisma } from "../services/prisma";
import { authenticate, authorize, AuthRequest } from "../middleware/auth";

const router = Router();

router.use(authenticate, authorize(UserRole.ADMIN));

function pagination(req: AuthRequest) {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  return { page, limit, skip: (page - 1) * limit };
}

// ADMIN OVERVIEW
router.get("/overview", async (_req: AuthRequest, res: Response) => {
  const [
    users,
    learners,
    instructors,
    courses,
    publishedCourses,
    enrollments,
    lessons,
    attempts,
    submissions,
    certificates
  ] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { role: UserRole.LEARNER } }),
    prisma.user.count({
      where: {
        role: {
          in: [UserRole.INSTRUCTOR, UserRole.COURSE_AUTHOR]
        }
      }
    }),
    prisma.course.count(),
    prisma.course.count({ where: { status: CourseStatus.PUBLISHED } }),
    prisma.enrollment.count(),
    prisma.lesson.count(),
    prisma.attempt.count(),
    prisma.assignmentSubmission.count(),
    prisma.certificate.count()
  ]);

  return res.json({
    data: {
      users,
      learners,
      instructors,
      courses,
      publishedCourses,
      enrollments,
      lessons,
      assessmentAttempts: attempts,
      assignmentSubmissions: submissions,
      certificates
    }
  });
});

// ADMIN USER MANAGEMENT - READ ONLY
router.get("/users", async (req: AuthRequest, res: Response) => {
  const { page, limit, skip } = pagination(req);
  const search = String(req.query.search || "").trim();

  const where = search
    ? {
        OR: [
          { name: { contains: search, mode: "insensitive" as const } },
          { email: { contains: search, mode: "insensitive" as const } }
        ]
      }
    : {};

  const [data, total] = await Promise.all([
    prisma.user.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        createdAt: true
      }
    }),
    prisma.user.count({ where })
  ]);

  return res.json({
    data,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit)
    }
  });
});

// ADMIN COURSE MANAGEMENT - READ ONLY
router.get("/courses", async (req: AuthRequest, res: Response) => {
  const { page, limit, skip } = pagination(req);
  const search = String(req.query.search || "").trim();

  const where = search
    ? {
        title: {
          contains: search,
          mode: "insensitive" as const
        }
      }
    : {};

  const [data, total] = await Promise.all([
    prisma.course.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        title: true,
        slug: true,
        status: true,
        createdAt: true,
        instructor: {
          select: {
            id: true,
            name: true
          }
        },
        _count: {
          select: {
            topics: true,
            enrollments: true
          }
        }
      }
    }),
    prisma.course.count({ where })
  ]);

  return res.json({
    data,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit)
    }
  });
});

export default router;
