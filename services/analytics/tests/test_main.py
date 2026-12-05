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
        json=[{
            "learner_id": "learner-1",
            "completed_lessons": 8,
            "total_lessons": 10
        }]
    )
    assert response.status_code == 200
    assert response.json()["results"][0]["completion_percentage"] == 80.0


def test_zero_total_lessons():
    response = client.post(
        "/analytics/progress",
        json=[{
            "learner_id": "learner-2",
            "completed_lessons": 0,
            "total_lessons": 0
        }]
    )
    assert response.status_code == 200
    assert response.json()["results"][0]["completion_percentage"] == 0


def test_completed_cannot_exceed_total():
    response = client.post(
        "/analytics/progress",
        json=[{
            "learner_id": "learner-3",
            "completed_lessons": 11,
            "total_lessons": 10
        }]
    )
    assert response.status_code == 422


def test_negative_progress_rejected():
    response = client.post(
        "/analytics/progress",
        json=[{
            "learner_id": "learner-4",
            "completed_lessons": -1,
            "total_lessons": 10
        }]
    )
    assert response.status_code == 422


def test_mcq_grading_all_correct():
    response = client.post("/grading/mcq", json={
        "questions": [
            {"question_id": "q1", "correct_answer": "A", "points": 2},
            {"question_id": "q2", "correct_answer": "B", "points": 3}
        ],
        "answers": {"q1": "a", "q2": "B"},
        "passing_score": 60
    })

    assert response.status_code == 200
    body = response.json()
    assert body["earned_points"] == 5
    assert body["percentage"] == 100
    assert body["passed"] is True


def test_mcq_grading_incorrect_answer():
    response = client.post("/grading/mcq", json={
        "questions": [
            {"question_id": "q1", "correct_answer": "A", "points": 2}
        ],
        "answers": {"q1": "B"}
    })

    assert response.status_code == 200
    assert response.json()["earned_points"] == 0
    assert response.json()["passed"] is False


def test_mcq_rejects_unknown_question():
    response = client.post("/grading/mcq", json={
        "questions": [
            {"question_id": "q1", "correct_answer": "A"}
        ],
        "answers": {"unknown": "A"}
    })
    assert response.status_code == 400


def test_mcq_rejects_duplicate_question_ids():
    response = client.post("/grading/mcq", json={
        "questions": [
            {"question_id": "q1", "correct_answer": "A"},
            {"question_id": "q1", "correct_answer": "B"}
        ],
        "answers": {}
    })
    assert response.status_code == 400


def test_rubric_grading():
    response = client.post("/grading/rubric", json={
        "criteria": [
            {
                "criterion_id": "r1",
                "title": "Code quality",
                "max_points": 40,
                "awarded_points": 35,
                "feedback": "Good structure"
            },
            {
                "criterion_id": "r2",
                "title": "Testing",
                "max_points": 60,
                "awarded_points": 50
            }
        ]
    })

    assert response.status_code == 200
    body = response.json()
    assert body["earned_points"] == 85
    assert body["maximum_points"] == 100
    assert body["percentage"] == 85


def test_rubric_rejects_excess_score():
    response = client.post("/grading/rubric", json={
        "criteria": [{
            "criterion_id": "r1",
            "title": "Testing",
            "max_points": 10,
            "awarded_points": 11
        }]
    })
    assert response.status_code == 422


def test_course_completion_analytics():
    response = client.post("/analytics/course-completion", json=[
        {
            "learner_id": "l1",
            "course_id": "python",
            "completed_lessons": 10,
            "total_lessons": 10
        },
        {
            "learner_id": "l2",
            "course_id": "python",
            "completed_lessons": 5,
            "total_lessons": 10
        }
    ])

    assert response.status_code == 200
    course = response.json()["courses"][0]
    assert course["total_learners"] == 2
    assert course["completed_learners"] == 1
    assert course["completion_rate"] == 50


def test_cohort_performance():
    response = client.post("/analytics/cohort-performance", json=[
        {"learner_id": "l1", "cohort_id": "batch-a", "score_percentage": 80},
        {"learner_id": "l2", "cohort_id": "batch-a", "score_percentage": 40}
    ])

    assert response.status_code == 200
    cohort = response.json()["cohorts"][0]
    assert cohort["average_score"] == 60
    assert cohort["pass_count"] == 1
    assert cohort["pass_rate"] == 50


def test_at_risk_learner_detection():
    response = client.post("/analytics/at-risk", json=[
        {
            "learner_id": "l1",
            "completed_lessons": 1,
            "total_lessons": 10,
            "last_activity_days": 20
        },
        {
            "learner_id": "l2",
            "completed_lessons": 8,
            "total_lessons": 10,
            "last_activity_days": 1
        }
    ])

    assert response.status_code == 200
    body = response.json()
    assert body["at_risk_count"] == 1
    assert body["learners"][0]["risk_level"] == "HIGH"


def test_csv_import():
    response = client.post("/imports/learners/csv", json={
        "content": (
            "learner_id,completed_lessons,total_lessons\n"
            "l1,5,10\n"
            "l2,12,10\n"
        )
    })

    assert response.status_code == 200
    body = response.json()
    assert body["valid_count"] == 1
    assert body["error_count"] == 1


def test_csv_rejects_missing_columns():
    response = client.post("/imports/learners/csv", json={
        "content": "name,score\nAnuj,80\n"
    })
    assert response.status_code == 400


def test_certificate_eligibility():
    response = client.post("/certificates/prepare", json={
        "learner_id": "l1",
        "course_id": "python",
        "completion_percentage": 100,
        "assessment_passed": True
    })

    assert response.status_code == 200
    assert response.json()["eligible"] is True


def test_certificate_not_eligible():
    response = client.post("/certificates/prepare", json={
        "learner_id": "l1",
        "course_id": "python",
        "completion_percentage": 90,
        "assessment_passed": True
    })

    assert response.status_code == 200
    assert response.json()["eligible"] is False
