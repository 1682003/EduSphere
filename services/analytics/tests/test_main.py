from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)

def test_health():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"

def test_progress_calculation():
    response = client.post(
        "/analytics/progress",
        json=[
            {
                "learner_id": "learner-1",
                "completed_lessons": 8,
                "total_lessons": 10
            }
        ]
    )
    assert response.status_code == 200
    assert response.json()["results"][0]["completion_percentage"] == 80.0

def test_zero_total_lessons():
    response = client.post(
        "/analytics/progress",
        json=[
            {
                "learner_id": "learner-2",
                "completed_lessons": 0,
                "total_lessons": 0
            }
        ]
    )
    assert response.status_code == 200
    assert response.json()["results"][0]["completion_percentage"] == 0

def test_completed_cannot_exceed_total():
    response = client.post(
        "/analytics/progress",
        json=[
            {
                "learner_id": "learner-3",
                "completed_lessons": 11,
                "total_lessons": 10
            }
        ]
    )
    assert response.status_code == 422

def test_negative_progress_rejected():
    response = client.post(
        "/analytics/progress",
        json=[
            {
                "learner_id": "learner-4",
                "completed_lessons": -1,
                "total_lessons": 10
            }
        ]
    )
    assert response.status_code == 422
