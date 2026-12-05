from fastapi import FastAPI
from pydantic import BaseModel
from typing import List

app = FastAPI(
    title="EduSphere Analytics Service",
    version="1.0.0",
    description="Learning analytics and grading utilities"
)

class LearnerProgress(BaseModel):
    learner_id: str
    completed_lessons: int
    total_lessons: int

@app.get("/health")
def health():
    return {"status": "ok", "service": "edusphere-analytics"}

@app.post("/analytics/progress")
def calculate_progress(records: List[LearnerProgress]):
    results = []
    for record in records:
        percentage = (
            round(record.completed_lessons / record.total_lessons * 100, 2)
            if record.total_lessons > 0 else 0
        )
        results.append({
            "learner_id": record.learner_id,
            "completion_percentage": percentage
        })
    return {"results": results}
