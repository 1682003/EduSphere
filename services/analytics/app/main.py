from fastapi import FastAPI
from pydantic import BaseModel, Field, model_validator
from typing import List

app = FastAPI(
    title="EduSphere Analytics Service",
    version="1.0.0",
    description="Learning analytics and grading utilities"
)

class LearnerProgress(BaseModel):
    learner_id: str = Field(min_length=1)
    completed_lessons: int = Field(ge=0)
    total_lessons: int = Field(ge=0)

    @model_validator(mode="after")
    def validate_progress(self):
        if self.completed_lessons > self.total_lessons:
            raise ValueError(
                "Completed lessons cannot exceed total lessons"
            )
        return self

@app.get("/health")
def health():
    return {"status": "ok", "service": "edusphere-analytics"}

@app.post("/analytics/progress")
def calculate_progress(records: List[LearnerProgress]):
    results = []

    for record in records:
        percentage = (
            round(
                record.completed_lessons / record.total_lessons * 100,
                2
            )
            if record.total_lessons > 0 else 0
        )

        results.append({
            "learner_id": record.learner_id,
            "completed_lessons": record.completed_lessons,
            "total_lessons": record.total_lessons,
            "completion_percentage": percentage
        })

    return {"results": results}
