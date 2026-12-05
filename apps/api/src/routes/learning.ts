import { Router, Response } from "express";
import { z } from "zod";
import {
  UserRole,
  CourseStatus,
  LessonStatus
} from "@prisma/client";

import { prisma } from "../services/prisma";

import {
  authenticate,
  authorize,
  AuthRequest
} from "../middleware/auth";

const router = Router();

const topicSchema = z.object({
  title: z.string().trim().min(2).max(150),
  description: z.string().max(5000).optional(),
  position: z.number().int().min(1)
});

const lessonSchema = z.object({
  title: z.string().trim().min(2).max(150),
  content: z.string().max(50000).optional(),
  videoUrl: z.string().url().optional().nullable(),
  position: z.number().int().min(1)
});

async function ownsCourse(courseId: string, userId: string, role: UserRole) {
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    select: {
      id: true,
      instructorId: true
    }
  });

  if (!course) return false;

  return role === UserRole.ADMIN || course.instructorId === userId;
}

// --------------------------------------------------
// CREATE TOPIC
// --------------------------------------------------

router.post(
  "/courses/:courseId/topics",
  authenticate,
  authorize(
    UserRole.INSTRUCTOR,
    UserRole.COURSE_AUTHOR,
    UserRole.ADMIN
  ),
  async (req: AuthRequest, res: Response) => {
    const courseId = String(req.params.courseId);

    if (!(await ownsCourse(courseId, req.user!.id, req.user!.role))) {
      return res.status(404).json({
        error: "Course not found or access denied"
      });
    }

    const parsed = topicSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        error: "Invalid topic data",
        details: parsed.error.flatten()
      });
    }

    const topic = await prisma.topic.create({
      data: {
        ...parsed.data,
        description: parsed.data.description ?? "",
        courseId
      }
    });

    return res.status(201).json({ topic });
  }
);

// --------------------------------------------------
// CREATE LESSON
// --------------------------------------------------

router.post(
  "/topics/:topicId/lessons",
  authenticate,
  authorize(
    UserRole.INSTRUCTOR,
    UserRole.COURSE_AUTHOR,
    UserRole.ADMIN
  ),
  async (req: AuthRequest, res: Response) => {
    const topicId = String(req.params.topicId);

    const topic = await prisma.topic.findUnique({
      where: { id: topicId },
      include: { course: true }
    });

    if (
      !topic ||
      (
        req.user!.role !== UserRole.ADMIN &&
        topic.course.instructorId !== req.user!.id
      )
    ) {
      return res.status(404).json({
        error: "Topic not found or access denied"
      });
    }

    const parsed = lessonSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        error: "Invalid lesson data",
        details: parsed.error.flatten()
      });
    }

    const lesson = await prisma.lesson.create({
      data: {
        ...parsed.data,
        content: parsed.data.content ?? "",
        topicId,
        isPublished: false
      }
    });

    return res.status(201).json({ lesson });
  }
);

// --------------------------------------------------
// PUBLISH COURSE
// --------------------------------------------------

router.patch(
  "/courses/:courseId/publish",
  authenticate,
  authorize(
    UserRole.INSTRUCTOR,
    UserRole.COURSE_AUTHOR,
    UserRole.ADMIN
  ),
  async (req: AuthRequest, res: Response) => {
    const courseId = String(req.params.courseId);

    const course = await prisma.course.findUnique({
      where: { id: courseId },
      include: {
        topics: {
          include: {
            lessons: true
          }
        }
      }
    });

    if (
      !course ||
      (
        req.user!.role !== UserRole.ADMIN &&
        course.instructorId !== req.user!.id
      )
    ) {
      return res.status(404).json({
        error: "Course not found or access denied"
      });
    }

    const lessons = course.topics.flatMap(topic => topic.lessons);

    if (lessons.length === 0) {
      return res.status(400).json({
        error: "A course must contain at least one lesson before publishing"
      });
    }

    await prisma.$transaction(async tx => {
      await tx.lesson.updateMany({
        where: {
          topic: { courseId }
        },
        data: { isPublished: true }
      });

      await tx.course.update({
        where: { id: courseId },
        data: { status: CourseStatus.PUBLISHED }
      });
    });

    return res.json({
      message: "Course published successfully",
      courseId
    });
  }
);

// --------------------------------------------------
// GET ENROLLED LEARNER COURSES
// --------------------------------------------------

router.get(
  "/my-courses",
  authenticate,
  authorize(UserRole.LEARNER),
  async (req: AuthRequest, res: Response) => {
    const enrollments = await prisma.enrollment.findMany({
      where: {
        userId: req.user!.id,
        status: "ACTIVE"
      },
      include: {
        course: {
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
        }
      }
    });

    return res.json({ data: enrollments });
  }
);

// --------------------------------------------------
// GET LESSON WITH ENROLLMENT AND SEQUENCE CHECK
// --------------------------------------------------

router.get(
  "/lessons/:lessonId",
  authenticate,
  async (req: AuthRequest, res: Response) => {
    const lessonId = String(req.params.lessonId);

    const lesson = await prisma.lesson.findUnique({
      where: { id: lessonId },
      include: {
        topic: {
          include: {
            course: true
          }
        }
      }
    });

    if (!lesson || !lesson.isPublished) {
      return res.status(404).json({
        error: "Published lesson not found"
      });
    }

    const courseId = lesson.topic.courseId;
    const role = req.user!.role;

    const isOwner =
      role === UserRole.ADMIN ||
      lesson.topic.course.instructorId === req.user!.id;

    if (!isOwner) {
      const enrollment = await prisma.enrollment.findUnique({
        where: {
          userId_courseId: {
            userId: req.user!.id,
            courseId
          }
        }
      });

      if (!enrollment || enrollment.status !== "ACTIVE") {
        return res.status(403).json({
          error: "Active course enrollment required"
        });
      }

      const previousLessons = await prisma.lesson.findMany({
        where: {
          topic: { courseId },
          isPublished: true,
          OR: [
            {
              topic: {
                position: { lt: lesson.topic.position }
              }
            },
            {
              topic: {
                position: lesson.topic.position
              },
              position: { lt: lesson.position }
            }
          ]
        },
        include: {
          progress: {
            where: {
              userId: req.user!.id
            }
          }
        },
        orderBy: [
          { topic: { position: "asc" } },
          { position: "asc" }
        ]
      });

      const locked = previousLessons.some(previous =>
        previous.progress[0]?.status !== LessonStatus.COMPLETED
      );

      if (locked) {
        return res.status(403).json({
          error: "Complete previous lessons before accessing this lesson"
        });
      }
    }

    return res.json({
      lesson: {
        id: lesson.id,
        title: lesson.title,
        content: lesson.content,
        videoUrl: lesson.videoUrl,
        position: lesson.position,
        topic: {
          id: lesson.topic.id,
          title: lesson.topic.title
        },
        course: {
          id: lesson.topic.course.id,
          title: lesson.topic.course.title
        }
      }
    });
  }
);

// --------------------------------------------------
// SAVE LESSON PROGRESS
// --------------------------------------------------

router.put(
  "/lessons/:lessonId/progress",
  authenticate,
  authorize(UserRole.LEARNER),
  async (req: AuthRequest, res: Response) => {
    const lessonId = String(req.params.lessonId);

    const parsed = z.object({
      status: z.enum(["IN_PROGRESS", "COMPLETED"])
    }).safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        error: "Progress status must be IN_PROGRESS or COMPLETED"
      });
    }

    const lesson = await prisma.lesson.findUnique({
      where: { id: lessonId },
      include: {
        topic: {
          include: { course: true }
        }
      }
    });

    if (!lesson || !lesson.isPublished) {
      return res.status(404).json({
        error: "Lesson not found"
      });
    }

    const enrollment = await prisma.enrollment.findUnique({
      where: {
        userId_courseId: {
          userId: req.user!.id,
          courseId: lesson.topic.courseId
        }
      }
    });

    if (!enrollment || enrollment.status !== "ACTIVE") {
      return res.status(403).json({
        error: "Active enrollment required"
      });
    }

    if (parsed.data.status === "COMPLETED") {
      const previousLessons = await prisma.lesson.findMany({
        where: {
          topic: { courseId: lesson.topic.courseId },
          isPublished: true,
          OR: [
            {
              topic: {
                position: { lt: lesson.topic.position }
              }
            },
            {
              topic: {
                position: lesson.topic.position
              },
              position: { lt: lesson.position }
            }
          ]
        },
        include: {
          progress: {
            where: { userId: req.user!.id }
          }
        }
      });

      if (previousLessons.some(
        previous => previous.progress[0]?.status !== "COMPLETED"
      )) {
        return res.status(403).json({
          error: "Previous lessons must be completed first"
        });
      }
    }

    // Enforce sequential access for every progress update.
    const orderedLessons = await prisma.lesson.findMany({
      where: {
        topic: { courseId: lesson.topic.courseId },
        isPublished: true
      },
      orderBy: [
        { topic: { position: "asc" } },
        { position: "asc" }
      ],
      select: { id: true }
    });

    const targetIndex = orderedLessons.findIndex(
      item => item.id === lessonId
    );

    if (targetIndex < 0) {
      return res.status(404).json({ error: "Published lesson not found" });
    }

    const previousLessonIds = orderedLessons
      .slice(0, targetIndex)
      .map(item => item.id);

    if (previousLessonIds.length > 0) {
      const completedPrevious = await prisma.lessonProgress.count({
        where: {
          userId: req.user!.id,
          lessonId: { in: previousLessonIds },
          status: LessonStatus.COMPLETED
        }
      });

      if (completedPrevious !== previousLessonIds.length) {
        return res.status(403).json({
          error: "Complete previous lessons before updating this lesson"
        });
      }
    }
    const progress = await prisma.lessonProgress.upsert({
      where: {
        userId_lessonId: {
          userId: req.user!.id,
          lessonId
        }
      },
      update: {
        status: parsed.data.status,
        completedAt: parsed.data.status === "COMPLETED"
          ? new Date()
          : null
      },
      create: {
        userId: req.user!.id,
        lessonId,
        status: parsed.data.status,
        completedAt: parsed.data.status === "COMPLETED"
          ? new Date()
          : null
      }
    });

    return res.json({
      message: "Progress saved",
      progress
    });
  }
);

export default router;