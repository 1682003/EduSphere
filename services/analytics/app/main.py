from __future__ import annotations

import csv
import io
from collections import defaultdict
from typing import Any

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field, model_validator


app = FastAPI(
    title="EduSphere Analytics and Grading Service",
    version="2.0.0",
    description="Deterministic grading, learner analytics and certificate preparation."
)


# ============================================================
# MODELS
# ============================================================

class LearnerProgress(BaseModel):
    learner_id: str = Field(min_length=1)
    completed_lessons: int = Field(ge=0)
    total_lessons: int = Field(ge=0)
    course_id: str = Field(default="default")
    cohort_id: str = Field(default="default")
    last_activity_days: int = Field(default=0, ge=0)

    @model_validator(mode="after")
    def validate_progress(self):
        if self.completed_lessons > self.total_lessons:
            raise ValueError("Completed lessons cannot exceed total lessons")
        return self


class MCQQuestion(BaseModel):
    question_id: str = Field(min_length=1)
    correct_answer: Any
    points: float = Field(default=1, gt=0)


class MCQGradingRequest(BaseModel):
    questions: list[MCQQuestion] = Field(min_length=1)
    answers: dict[str, Any]
    passing_score: float = Field(default=60, ge=0, le=100)


class RubricCriterionInput(BaseModel):
    criterion_id: str = Field(min_length=1)
    title: str = Field(min_length=1)
    max_points: float = Field(gt=0)
    awarded_points: float = Field(ge=0)
    feedback: str = ""

    @model_validator(mode="after")
    def validate_awarded_points(self):
        if self.awarded_points > self.max_points:
            raise ValueError("Awarded points cannot exceed maximum points")
        return self


class RubricGradingRequest(BaseModel):
    criteria: list[RubricCriterionInput] = Field(min_length=1)


class CertificateEligibilityRequest(BaseModel):
    learner_id: str = Field(min_length=1)
    course_id: str = Field(min_length=1)
    completion_percentage: float = Field(ge=0, le=100)
    assessment_passed: bool


class CohortScore(BaseModel):
    learner_id: str = Field(min_length=1)
    cohort_id: str = Field(min_length=1)
    score_percentage: float = Field(ge=0, le=100)


# ============================================================
# COMMON UTILITIES
# ============================================================

def normalize_answer(value: Any) -> Any:
    """Normalize strings while preserving non-string answer types."""
    if isinstance(value, str):
        return value.strip().casefold()
    if isinstance(value, list):
        return [normalize_answer(item) for item in value]
    if isinstance(value, dict):
        return {
            key: normalize_answer(item)
            for key, item in sorted(value.items())
        }
    return value


def calculate_percentage(earned: float, maximum: float) -> float:
    if maximum <= 0:
        return 0.0
    return round((earned / maximum) * 100, 2)


# ============================================================
# HEALTH
# ============================================================

@app.get("/health")
def health():
    return {
        "status": "ok",
        "service": "edusphere-analytics",
        "version": "2.0.0"
    }


# ============================================================
# MCQ AUTOMATIC GRADING
# ============================================================

@app.post("/grading/mcq")
def grade_mcq(request: MCQGradingRequest):
    question_ids = [question.question_id for question in request.questions]

    if len(question_ids) != len(set(question_ids)):
        raise HTTPException(
            status_code=400,
            detail="Duplicate question IDs are not allowed"
        )

    unknown_answers = set(request.answers) - set(question_ids)

    if unknown_answers:
        raise HTTPException(
            status_code=400,
            detail={
                "message": "Answers contain unknown question IDs",
                "unknown_question_ids": sorted(unknown_answers)
            }
        )

    results = []
    earned = 0.0
    maximum = 0.0

    for question in request.questions:
        maximum += question.points

        submitted = request.answers.get(question.question_id)
        correct = (
            normalize_answer(submitted)
            == normalize_answer(question.correct_answer)
        )

        points_earned = question.points if correct else 0.0
        earned += points_earned

        results.append({
            "question_id": question.question_id,
            "is_correct": correct,
            "points_earned": points_earned,
            "max_points": question.points
        })

    percentage = calculate_percentage(earned, maximum)

    return {
        "grading_method": "deterministic_mcq",
        "earned_points": round(earned, 2),
        "maximum_points": round(maximum, 2),
        "percentage": percentage,
        "passing_score": request.passing_score,
        "passed": percentage >= request.passing_score,
        "question_results": results
    }


# ============================================================
# RUBRIC-BASED ASSIGNMENT GRADING
# ============================================================

@app.post("/grading/rubric")
def grade_rubric(request: RubricGradingRequest):
    ids = [criterion.criterion_id for criterion in request.criteria]

    if len(ids) != len(set(ids)):
        raise HTTPException(
            status_code=400,
            detail="Duplicate rubric criterion IDs are not allowed"
        )

    earned = sum(item.awarded_points for item in request.criteria)
    maximum = sum(item.max_points for item in request.criteria)

    results = [
        {
            "criterion_id": item.criterion_id,
            "title": item.title,
            "awarded_points": item.awarded_points,
            "max_points": item.max_points,
            "feedback": item.feedback
        }
        for item in request.criteria
    ]

    return {
        "grading_method": "rubric",
        "earned_points": round(earned, 2),
        "maximum_points": round(maximum, 2),
        "percentage": calculate_percentage(earned, maximum),
        "criteria": results
    }


# ============================================================
# LEARNER PROGRESS
# ============================================================

@app.post("/analytics/progress")
def calculate_progress(records: list[LearnerProgress]):
    results = []

    for record in records:
        percentage = calculate_percentage(
            record.completed_lessons,
            record.total_lessons
        )

        results.append({
            "learner_id": record.learner_id,
            "course_id": record.course_id,
            "cohort_id": record.cohort_id,
            "completed_lessons": record.completed_lessons,
            "total_lessons": record.total_lessons,
            "completion_percentage": percentage
        })

    return {"results": results}


# ============================================================
# COURSE COMPLETION ANALYTICS
# ============================================================

@app.post("/analytics/course-completion")
def course_completion(records: list[LearnerProgress]):
    courses = defaultdict(list)

    for record in records:
        percentage = calculate_percentage(
            record.completed_lessons,
            record.total_lessons
        )
        courses[record.course_id].append(percentage)

    results = []

    for course_id, percentages in sorted(courses.items()):
        completed = sum(value >= 100 for value in percentages)

        results.append({
            "course_id": course_id,
            "total_learners": len(percentages),
            "completed_learners": completed,
            "completion_rate": calculate_percentage(
                completed,
                len(percentages)
            ),
            "average_progress": round(
                sum(percentages) / len(percentages), 2
            )
        })

    return {"courses": results}


# ============================================================
# COHORT PERFORMANCE
# ============================================================

@app.post("/analytics/cohort-performance")
def cohort_performance(records: list[CohortScore]):
    cohorts = defaultdict(list)

    for record in records:
        cohorts[record.cohort_id].append(record.score_percentage)

    results = []

    for cohort_id, scores in sorted(cohorts.items()):
        results.append({
            "cohort_id": cohort_id,
            "learner_count": len(scores),
            "average_score": round(sum(scores) / len(scores), 2),
            "highest_score": max(scores),
            "lowest_score": min(scores),
            "pass_count": sum(score >= 60 for score in scores),
            "pass_rate": calculate_percentage(
                sum(score >= 60 for score in scores),
                len(scores)
            )
        })

    return {"cohorts": results}


# ============================================================
# AT-RISK LEARNER IDENTIFICATION
# Transparent rules:
# 1. Progress below 20%, OR
# 2. No activity for 14 or more days.
# ============================================================

@app.post("/analytics/at-risk")
def identify_at_risk(records: list[LearnerProgress]):
    results = []

    for record in records:
        percentage = calculate_percentage(
            record.completed_lessons,
            record.total_lessons
        )

        reasons = []

        if percentage < 20:
            reasons.append("LOW_PROGRESS_BELOW_20_PERCENT")

        if record.last_activity_days >= 14:
            reasons.append("INACTIVE_FOR_14_OR_MORE_DAYS")

        if reasons:
            results.append({
                "learner_id": record.learner_id,
                "course_id": record.course_id,
                "completion_percentage": percentage,
                "last_activity_days": record.last_activity_days,
                "risk_level": (
                    "HIGH" if len(reasons) == 2 else "MEDIUM"
                ),
                "reasons": reasons
            })

    return {
        "rules": {
            "low_progress_threshold": 20,
            "inactivity_threshold_days": 14
        },
        "at_risk_count": len(results),
        "learners": results
    }


# ============================================================
# CSV LEARNER DATA IMPORT / VALIDATION
# Required columns:
# learner_id,completed_lessons,total_lessons
# ============================================================

@app.post("/imports/learners/csv")
def import_learner_csv(payload: dict[str, str]):
    content = payload.get("content")

    if not content:
        raise HTTPException(
            status_code=400,
            detail="CSV content is required"
        )

    try:
        reader = csv.DictReader(io.StringIO(content))
        required = {
            "learner_id",
            "completed_lessons",
            "total_lessons"
        }

        if not reader.fieldnames or not required.issubset(
            set(reader.fieldnames)
        ):
            raise HTTPException(
                status_code=400,
                detail={
                    "message": "CSV is missing required columns",
                    "required_columns": sorted(required)
                }
            )

        valid_records = []
        errors = []

        for row_number, row in enumerate(reader, start=2):
            try:
                record = LearnerProgress(
                    learner_id=row["learner_id"],
                    completed_lessons=int(row["completed_lessons"]),
                    total_lessons=int(row["total_lessons"])
                )
                valid_records.append(record.model_dump())

            except Exception as error:
                errors.append({
                    "row": row_number,
                    "error": str(error)
                })

        return {
            "total_rows": len(valid_records) + len(errors),
            "valid_count": len(valid_records),
            "error_count": len(errors),
            "records": valid_records,
            "errors": errors
        }

    except csv.Error as error:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid CSV: {error}"
        )


# ============================================================
# CERTIFICATE ELIGIBILITY PREPARATION
# This prepares eligibility only. Actual issuance remains
# controlled by the authenticated LMS API.
# ============================================================

@app.post("/certificates/prepare")
def prepare_certificate(request: CertificateEligibilityRequest):
    eligible = (
        request.completion_percentage >= 100
        and request.assessment_passed
    )

    return {
        "learner_id": request.learner_id,
        "course_id": request.course_id,
        "eligible": eligible,
        "checks": {
            "course_completed": request.completion_percentage >= 100,
            "assessment_passed": request.assessment_passed
        },
        "message": (
            "Eligible for certificate issuance"
            if eligible
            else "Certificate requirements not satisfied"
        ),
        "issuance_note": (
            "Final issuance must be authorized by the LMS API."
        )
    }
