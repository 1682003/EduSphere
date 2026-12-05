import { Router, Response } from "express";
import { z } from "zod";
import { CourseStatus, UserRole } from "@prisma/client";
import { prisma } from "../services/prisma";
import {
  authenticate,
  authorize,
  AuthRequest
} from "../middleware/auth";

const router = Router();

const createCourseSchema = z.object({
  title: z.string().trim().min(3).max(150),
  description: z.string().max(10000).optional(),
  slug: z.string().trim().min(3).max(170)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
});

router.get("/", async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 12));
  const skip = (page - 1) * limit;

  const where = {
    status: CourseStatus.PUBLISHED
  };

  const [courses, total] = await prisma.$transaction([
    prisma.course.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        title: true,
        slug: true,
        description: true,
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
    data: courses,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit)
    }
  });
});

router.get(
  "/mine",
  authenticate,
  authorize(
    UserRole.INSTRUCTOR,
    UserRole.COURSE_AUTHOR,
    UserRole.ADMIN
  ),
  async (req: AuthRequest, res: Response) => {
    const where = req.user!.role === UserRole.ADMIN
      ? {}
      : { instructorId: req.user!.id };

    const courses = await prisma.course.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        topics: {
          orderBy: { position: "asc" },
          include: {
            lessons: {
              orderBy: { position: "asc" }
            }
          }
        },
        _count: {
          select: {
            enrollments: true,
            assessments: true,
            assignments: true
          }
        }
      }
    });

    return res.json({ data: courses });
  }
);
router.get("/:courseId", async (req, res) => {
  const course = await prisma.course.findFirst({
    where: {
      id: String(req.params.courseId),
      status: CourseStatus.PUBLISHED
    },
    include: {
      instructor: {
        select: { id: true, name: true }
      },
      topics: {
        orderBy: { position: "asc" },
        include: {
          lessons: {
            where: { isPublished: true },
            orderBy: { position: "asc" },
            select: {
              id: true,
              title: true,
              position: true
            }
          }
        }
      }
    }
  });

  if (!course) {
    return res.status(404).json({
      error: "Course not found"
    });
  }

  return res.json({ course });
});

router.post(
  "/",
  authenticate,
  authorize(
    UserRole.INSTRUCTOR,
    UserRole.COURSE_AUTHOR,
    UserRole.ADMIN
  ),
  async (req: AuthRequest, res: Response) => {
    const parsed = createCourseSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        error: "Invalid course data",
        details: parsed.error.flatten()
      });
    }

    const existing = await prisma.course.findUnique({
      where: { slug: parsed.data.slug }
    });

    if (existing) {
      return res.status(409).json({
        error: "Course slug already exists"
      });
    }

    const course = await prisma.course.create({
      data: {
        title: parsed.data.title,
        slug: parsed.data.slug,
        description: parsed.data.description ?? "",
        instructorId: req.user!.id,
        status: CourseStatus.DRAFT
      }
    });

    return res.status(201).json({ course });
  }
);

router.post(
  "/:courseId/enroll",
  authenticate,
  authorize(UserRole.LEARNER),
  async (req: AuthRequest, res: Response) => {
    const course = await prisma.course.findFirst({
      where: {
        id: String(req.params.courseId),
        status: CourseStatus.PUBLISHED
      }
    });

    if (!course) {
      return res.status(404).json({
        error: "Published course not found"
      });
    }

    const enrollment = await prisma.enrollment.upsert({
      where: {
        userId_courseId: {
          userId: req.user!.id,
          courseId: course.id
        }
      },
      update: {
        status: "ACTIVE"
      },
      create: {
        userId: req.user!.id,
        courseId: course.id
      }
    });

    return res.status(200).json({
      message: "Enrollment successful",
      enrollment
    });
  }
);

export default router;
