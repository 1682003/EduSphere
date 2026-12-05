# EduSphere Database Relationships

This is a high-level logical relationship diagram, not a substitute for the Prisma schema. The exact fields, optionality, indexes, uniqueness constraints and relation names are defined in `apps/api/prisma/schema.prisma`.

```mermaid
erDiagram
    User ||--o{ Course : instructs
    User ||--o{ Enrollment : enrolls
    User ||--o{ LessonProgress : tracks
    User ||--o{ Attempt : makes
    User ||--o{ AssignmentSubmission : submits
    User ||--o{ Certificate : receives
    User ||--o{ RefreshToken : owns

    Course ||--o{ Topic : contains
    Course ||--o{ Enrollment : has
    Course ||--o{ Assessment : contains
    Course ||--o{ Assignment : contains
    Course ||--o{ Certificate : awards

    Topic ||--o{ Lesson : contains
    Lesson ||--o{ LessonProgress : tracks
    Assessment ||--o{ Question : contains
    Assessment ||--o{ Attempt : has
    Attempt ||--o{ AttemptAnswer : records
    Assignment ||--o{ AssignmentSubmission : receives
    AssignmentSubmission ||--o{ RubricScore : receives
    Certificate }o--|| Course : belongs_to
```

## Main entity groups

- Identity: `User`, `RefreshToken`
- Course structure: `Course`, `Topic`, `Lesson`
- Learning: `Enrollment`, `LessonProgress`
- Assessment: `Assessment`, `Question`, `Attempt`, `AttemptAnswer`
- Assignment: `Assignment`, `AssignmentSubmission`, `RubricCriterion`, `RubricScore`
- Completion: `Certificate`

## Verification note

Run Prisma schema validation and migration checks before changing the model. Never reset or drop the existing development database as a shortcut.