# MacroLog — System Design

## 1. System Overview & Core Pillars

MacroLog is a workout and macro tracking app that parses fitness screenshots and adjusts your daily calorie and protein goals based on what you are training for.

| Pillar / Constraint | Principle | Implementation Rule |
|---|---|---|
| **Constraint 1: Workouts** | **100% Screenshot-Driven** | Never build manual workout forms. The only way to log workouts is uploading screenshots from fitness apps (Apple Fitness, Garmin, Strava, Hevy, Strong). Gemini extracts the numbers (calories, duration, heart rate, volume lifted, and muscle groups). |
| **Constraint 2: Foods** | **Log Once, Reuse Forever** | The first time you eat something, describe it in plain words. Gemini estimates the calories and macros once and saves it to your library. When you log that food again, you pick it from the library with zero AI calls. |
| **Constraint 3: Tsom Mode** | **Orthodox Fasting Toggle** | A global toggle (`UserProfile.tsomMode`). When on, the food library and recommendations only show fasting-compliant foods (`isFasting = true`). |
| **Pillar 4: Training Goal & Daily Adjustment** | **Goal-Based Target Recalibration** | You write what you are training for in a text box (e.g. *"build muscle while maintaining endurance for running"*). If you burn calories working out, the app adds those calories to your daily target so you do not lose weight by accident, and gives you a rating for the day. |
| **Pillar 5: Strength & Recovery** | **Deterministic Recovery & Visual Muscle Map** | Tracks muscle recovery percentage using a strict mathematical time-decay formula (no AI for the math). Maps sports (soccer, tennis, swimming) into muscle fatigue points. Displays an interactive front/back muscle map using `react-body-highlighter` (green/yellow/red). AI session grader recommends tomorrow's workout targeting fresh muscles. |

---

## 2. High-Level System Architecture

```mermaid
flowchart TD
    subgraph Client ["Client Layer (Next.js App Router / Responsive iOS & Desktop)"]
        Dashboard["Dashboard (/)<br/>• Training Goal Box<br/>• Daily Goal Rating Card<br/>• Biometrics &amp; Target Weight<br/>• Macro Balance Rings"]
        WorkoutsUI["Workouts (/workouts)<br/>• Screenshot Upload<br/>• Volume &amp; Muscle Group Badges<br/>• Mobile Cards &amp; Desktop Table"]
        FoodsUI["Foods (/foods)<br/>• Plain-Text Meal Entry<br/>• Saved Food Library<br/>• Tsom Mode Filter"]
        RecoveryUI["Recovery &amp; Muscle Map<br/>• react-body-highlighter (Front &amp; Back)<br/>• 0-100% Recovery Color Scale<br/>• AI Session Grader &amp; Next-Day Plan"]
        Nav["Global Header / Navigation"]
    end

    subgraph Server ["Server Layer (Next.js Route Handlers)"]
        CoachAPI["/api/coach<br/>GET (targets) / POST (AI rating)"]
        ProfileAPI["/api/profile<br/>GET / PATCH: Training Goal &amp; Target Weight"]
        WorkoutsAPI["/api/workouts<br/>GET / POST / DELETE: Workout CRUD"]
        ParseWorkoutAPI["/api/workouts/parse-screenshot<br/>POST: Multi-Image Gemini Vision Parser"]
        FoodsParseAPI["/api/foods/parse<br/>POST: First-time Meal Extraction"]
        FoodsLogAPI["/api/foods/log-saved<br/>POST: Zero-AI Repeat Food Logging"]
        RecommendAPI["/api/recommend<br/>POST: Meal Recommendation"]
        RecoveryAPI["/api/recovery<br/>GET: Deterministic Muscle Recovery %"]
        ExerciseAPI["/api/exercises<br/>GET: Searchable Exercise Catalog"]
        GradeAPI["/api/recovery/grade<br/>POST: AI Session Grader &amp; Tomorrow Workout Plan"]
    end

    subgraph AI ["AI Services (Google Gen AI SDK)"]
        GeminiVision["Gemini 2.5 Flash Vision<br/>Workout Screenshot Parser"]
        GeminiText["Gemini 2.5 Flash<br/>Macro Extraction, Meal Recommendation &amp; Session Grader"]
    end

    subgraph Storage ["Data Layer (Prisma ORM + SQLite)"]
        SQLite[("SQLite DB (dev.db)<br/>@prisma/adapter-libsql")]
        M_User["UserProfile<br/>(directive, targetWeight, baseline targets)"]
        M_Workout["WorkoutLog<br/>(calories, volumeKg, muscleGroups)"]
        M_Exercise["Exercise<br/>(catalog, targetMuscle, equipment)"]
        M_Set["WorkoutExerciseSet<br/>(sets, reps, weightKg)"]
        M_Food["FoodItem<br/>(name, calories, protein, fasting)"]
        M_Log["DailyFoodLog<br/>(date, quantity, mealSlot)"]
    end

    Dashboard --> CoachAPI & ProfileAPI & WorkoutsAPI & RecommendAPI
    WorkoutsUI --> ParseWorkoutAPI & WorkoutsAPI
    FoodsUI --> FoodsParseAPI & FoodsLogAPI & ProfileAPI
    RecoveryUI --> RecoveryAPI & ExerciseAPI & GradeAPI

    ParseWorkoutAPI --> GeminiVision
    FoodsParseAPI --> GeminiText
    RecommendAPI --> GeminiText
    GradeAPI --> GeminiText

    CoachAPI --> M_User & M_Workout & M_Log
    ProfileAPI --> M_User
    WorkoutsAPI --> M_Workout & M_Set
    ParseWorkoutAPI --> M_Workout
    FoodsParseAPI --> M_Food & M_Log
    FoodsLogAPI --> M_Log
    RecommendAPI --> M_Log & M_Workout & M_Food
    RecoveryAPI --> M_Workout & M_Set
    ExerciseAPI --> M_Exercise
    GradeAPI --> M_Workout & M_Set & M_User

    M_User & M_Workout & M_Exercise & M_Set & M_Food & M_Log --- SQLite
```

---

## 3. Data Model & Entity Relationships

The schema is persisted in SQLite via Prisma ORM with the LibSQL driver adapter.

```mermaid
erDiagram
    UserProfile {
        int id PK
        float weightKg "Current weight in kg"
        float heightCm "Current height in cm"
        float targetWeightKg "Target weight in kg"
        string trainingDirective "User goal description (e.g. build muscle, increase endurance)"
        int dailyCalorieTarget "Calibrated baseline target (e.g. 2600 kcal)"
        int dailyProteinTarget "Calibrated protein target (e.g. 150g)"
        boolean tsomMode "Orthodox fasting toggle"
    }

    WorkoutLog {
        int id PK
        string date "YYYY-MM-DD"
        string workoutType "e.g. 'Outdoor Run', 'Hypertrophy: Back & Biceps'"
        int activeCalories "Active energy burned (kcal)"
        int totalCalories "Total energy burned (kcal)"
        int durationMinutes "Total duration (min)"
        int avgHeartRate "Average BPM"
        int totalVolumeKg "Total volume lifted in kg (for strength workouts)"
        string muscleGroups "Muscle groups targeted (e.g. 'Back, Biceps')"
        string rawSummary "Auditing text / Gemini summary"
    }

    FoodItem {
        int id PK
        string name UK "Title generated by Gemini"
        string servingUnit "e.g. 'plate', 'bowl', 'g'"
        float calories
        float proteinG
        float carbsG
        float fatG
        boolean isFasting "True if compliant with Tsom fasting"
    }

    DailyFoodLog {
        int id PK
        string date "YYYY-MM-DD"
        int foodItemId FK
        float quantity "Multiplier (e.g. 1.0, 1.5)"
        string mealSlot "breakfast | lunch | dinner | snack"
    }

    Exercise {
        int id PK
        string name UK "e.g. Incline DB Press, Cable Row"
        string targetMuscle "chest | lats | quads | hamstrings | shoulders | etc."
        string secondaryMuscles "comma-separated"
        string category "strength | bodyweight | cardio"
        string equipment "barbell | dumbbell | cable | machine | bodyweight"
    }

    WorkoutExerciseSet {
        int id PK
        int workoutLogId FK
        int exerciseId FK
        int sets "Number of sets performed"
        int reps "Target/actual reps"
        float weightKg "Load lifted in kg"
    }

    FoodItem ||--o{ DailyFoodLog : "referenced by"
    WorkoutLog ||--o{ WorkoutExerciseSet : "contains"
    Exercise ||--o{ WorkoutExerciseSet : "performed in"
```

---

## 4. End-to-End Sequence Diagrams

### Flow 1: Workout Screenshot Intake (Cardio & Resistance/Strength Workouts)
Handles single or multiple screenshots (1–5 images) across sports and lifting apps (Apple Fitness, Garmin, Strava, Hevy, Strong). Gemini Vision extracts volume and exercises without manual form filling.

```mermaid
sequenceDiagram
    autonumber
    actor User as User (iPhone / Desktop)
    participant WorkoutsUI as /workouts Page
    participant API as POST /api/workouts/parse-screenshot
    participant Gemini as Gemini 2.5 Flash Vision
    participant DB as SQLite (WorkoutLog)

    User->>WorkoutsUI: Uploads 1-3 screenshots (e.g., Apple Fitness summary + Hevy back row/cable workout)
    WorkoutsUI->>WorkoutsUI: Renders thumbnail preview strip with remove buttons
    User->>WorkoutsUI: Taps "Extract workout data"
    WorkoutsUI->>API: Multipart FormData [files: Blob[], save: false]
    API->>API: Convert buffers to Base64 image parts
    API->>Gemini: generateContent(contents: [image1, image2, prompt], schema)
    Note over Gemini: Synthesizes cardio metrics (calories, HR, duration)<br/>AND strength metrics (volume lifted, exercises, muscle groups)
    Gemini-->>API: JSON { workoutType: "Back & Biceps", activeCalories: 380, durationMinutes: 50, avgHeartRate: 142, totalVolumeKg: 8400, muscleGroups: "Back, Biceps" }
    API-->>WorkoutsUI: Return { parsed: workoutObject }
    WorkoutsUI->>WorkoutsUI: Renders review card with Volume (8,400 kg) & Muscle Group badges
    User->>WorkoutsUI: Taps "Save workout"
    WorkoutsUI->>API: POST /api/workouts { ...parsedData }
    API->>DB: prisma.workoutLog.create()
    DB-->>API: workoutLog record
    API-->>WorkoutsUI: 201 Created
    WorkoutsUI->>WorkoutsUI: Updates Workout History list
```

---

### Flow 2: Training Goal Setup & Target Weight
Sets your training goal, biometrics, and target weight.

```mermaid
sequenceDiagram
    autonumber
    actor User as User
    participant Dashboard as Dashboard (/)
    participant ProfileAPI as PATCH /api/profile
    participant DB as SQLite (UserProfile)

    User->>Dashboard: Types goal directive in prompt box
    User->>Dashboard: Enters current weight, height, and target weight
    User->>Dashboard: Clicks "Save goal"
    Dashboard->>Dashboard: Calculates base targets from biometrics
    Dashboard->>ProfileAPI: PATCH /api/profile { trainingDirective, targetWeightKg, weightKg, heightCm, dailyCalorieTarget, dailyProteinTarget }
    ProfileAPI->>DB: prisma.userProfile.upsert()
    DB-->>ProfileAPI: Updated UserProfile
    ProfileAPI-->>Dashboard: 200 OK { profile }
    Dashboard->>Dashboard: Shows confirmation toast & updates baseline targets
```

---

### Flow 3: Daily Goal Calibration & Alignment Rating (Balancing Competing Goals)
Addresses the trade-off between **high-volume endurance work and strength/muscle goals**. Automatically scales daily targets so calories burned during training are accounted for.

```mermaid
sequenceDiagram
    autonumber
    actor User as User
    participant Dashboard as Dashboard (/)
    participant CoachAPI as POST /api/coach?date=today
    participant Gemini as Gemini 2.5 Flash
    participant DB as SQLite

    User->>Dashboard: Opens Dashboard
    Dashboard->>CoachAPI: POST /api/coach { date: "2026-11-26" }
    CoachAPI->>DB: Read UserProfile (directive, baseline 2,500 kcal, 160g protein)
    CoachAPI->>DB: Read today's WorkoutLogs (e.g. Trail Run, 950 active kcal)
    CoachAPI->>DB: Read today's DailyFoodLogs (calories & protein consumed)
    Note over CoachAPI: Dynamic Calibration Calculation:<br/>Baseline Target: 2,500 kcal<br/>+ Active Workout Burn: +950 kcal<br/>= Adjusted Target Today: 3,450 kcal & 160g protein
    CoachAPI->>Gemini: Evaluate workouts & intake against training directive
    Gemini-->>CoachAPI: Return { overallRating, staminaScore, hypertrophyScore, assessmentSummary, actionAdvice }
    CoachAPI-->>Dashboard: Return JSON { overallRating, staminaScore, hypertrophyScore, adjustedCalorieTarget: 3450, actionAdvice }
    Dashboard->>Dashboard: Displays Goal Alignment Card & advice
```

---

### Flow 4: First-Time Food Logging (Natural Language Parse & Save)

```mermaid
sequenceDiagram
    autonumber
    actor User as User
    participant FoodsUI as /foods Page
    participant API as POST /api/foods/parse
    participant Gemini as Gemini 2.5 Flash
    participant DB as SQLite (FoodItem & DailyFoodLog)

    User->>FoodsUI: Inputs "Rice with grilled chicken, roasted potato and pickle, 1 plate"
    User->>FoodsUI: Selects mealSlot: "lunch", date: "today"
    FoodsUI->>API: POST /api/foods/parse { description, mealSlot, date }
    API->>Gemini: Prompt + JSON Schema (evaluates macros, title, isFasting)
    Gemini-->>API: JSON { name: "Chicken, Rice & Potato Plate", calories: 680, proteinG: 48, carbsG: 72, fatG: 16, isFasting: false }
    API->>DB: prisma.foodItem.upsert(name)
    API->>DB: prisma.dailyFoodLog.create(foodItemId, quantity: 1, mealSlot)
    DB-->>API: Saved records
    API-->>FoodsUI: Return { foodItem, logEntry }
    FoodsUI->>FoodsUI: Appends to Saved Food Library + updates daily totals
```

---

### Flow 5: Repeat Food Log (Zero AI Tokens)

```mermaid
sequenceDiagram
    autonumber
    actor User as User
    participant FoodsUI as /foods Page
    participant API as POST /api/foods/log-saved
    participant DB as SQLite (DailyFoodLog)

    User->>FoodsUI: Taps "Chicken, Rice & Potato Plate" in Saved Library
    User->>FoodsUI: Selects quantity: 1.5, slot: "dinner"
    FoodsUI->>API: POST /api/foods/log-saved { foodItemId: 4, quantity: 1.5, mealSlot: "dinner", date }
    Note over API: ZERO LLM API CALLS
    API->>DB: prisma.dailyFoodLog.create({ foodItemId: 4, quantity: 1.5, ... })
    DB-->>API: Created record
    API-->>FoodsUI: Return { logEntry }
    FoodsUI->>FoodsUI: Updates daily macro totals immediately
```

---

### Flow 6: Strength Tracking, Deterministic Recovery & Tomorrow's Workout Plan
Computes muscle readiness using a mathematical time-decay curve (no AI for recovery math), maps field sports fatigue, renders the visual muscle diagram, and recommends tomorrow's session based on fresh muscles.

```mermaid
sequenceDiagram
    autonumber
    actor User as User
    participant RecoveryUI as Visual Muscle Map UI
    participant RecoveryAPI as GET /api/recovery
    participant GradeAPI as POST /api/recovery/grade
    participant DB as SQLite (WorkoutLog, Sets, Exercises)
    participant Gemini as Gemini 2.5 Flash

    User->>RecoveryUI: Opens Recovery tab / view
    RecoveryUI->>RecoveryAPI: GET /api/recovery?date=today
    RecoveryAPI->>DB: Fetch logged WorkoutSets & WorkoutLogs (strength sets & sports durations)
    Note over RecoveryAPI: 1. Multi-Sport Mapping:<br/>Soccer 90min -> 6 sets Quads, 5 sets Hamstrings, 5 sets Calves<br/>Tennis 60min -> 4 sets Shoulders, 3 sets Triceps, 3 sets Quads<br/>Swimming 45min -> 4 sets Lats, 4 sets Shoulders, 2 sets Chest
    Note over RecoveryAPI: 2. Deterministic Time-Decay Formula (Zero AI):<br/>Recovery % = 100 - (FatigueLoad * e^(-deltaT / tau))<br/>Computes exact 0%-100% per muscle group
    RecoveryAPI-->>RecoveryUI: Return { muscles: { chest: 92%, lats: 45%, quads: 38%, ... } }
    RecoveryUI->>RecoveryUI: Renders react-body-highlighter Front/Back anatomy map:<br/>• Green (80-100%): Chest, Triceps, Glutes<br/>• Yellow (50-79%): Shoulders, Biceps, Core<br/>• Red (0-49%): Quads, Hamstrings, Calves, Lats
    User->>RecoveryUI: Clicks "Grade Today & Plan Tomorrow"
    RecoveryUI->>GradeAPI: POST /api/recovery/grade { date: today }
    GradeAPI->>DB: Read today's volume & current recovery % states
    GradeAPI->>Gemini: Prompt with (todaySets, recoveryPercentages, userGoal)
    Note over Gemini: Evaluates session grade (e.g. A-).<br/>Recommends tomorrow targeting fresh green muscles (Chest/Triceps)<br/>while resting red/yellow muscles (Quads/Lats).
    Gemini-->>GradeAPI: Return { sessionGrade: "A-", recommendedTomorrow: { focus: "Upper Push", targetMuscles: ["chest", "triceps"] } }
    GradeAPI-->>RecoveryUI: Return grade & next workout plan
```

---

## 5. API Reference Specifications

### 5.1 Goal & Daily Rating API

#### `GET / POST /api/coach`
`GET` returns deterministic daily targets and intake totals (zero Gemini calls). `POST` also runs the Gemini evaluation when workouts or meals exist for the date.

- **Query / JSON Body Parameters**:
  - `date` (`string`, Optional): Date formatted as `YYYY-MM-DD`. Defaults to today.
- **Response (`200 OK`)**:
```json
{
  "date": "2026-11-26",
  "profile": {
    "currentWeightKg": 75,
    "targetWeightKg": 80,
    "heightCm": 178,
    "trainingDirective": "Build muscle while maintaining high endurance."
  },
  "intake": {
    "consumedCalories": 2100,
    "consumedProtein": 125,
    "activeBurn": 950,
    "totalWorkoutMinutes": 105
  },
  "targets": {
    "baselineCalories": 2500,
    "baselineProtein": 160,
    "adjustedCalorieTarget": 3450,
    "remainingCalories": 1350,
    "remainingProtein": 35
  },
  "evaluation": {
    "isEvaluated": true,
    "overallRating": 7.5,
    "staminaScore": 9.0,
    "hypertrophyScore": 6.0,
    "assessmentSummary": "Long trail run logged (950 kcal burn over 105 mins). Great conditioning work, but you still have 1,350 kcal remaining to hit your adjusted target.",
    "actionAdvice": "Add a high-carb, 35g+ protein dinner to cover the remaining calorie gap."
  }
}
```

---

#### `GET /api/profile` & `PATCH /api/profile`
Reads or updates the user's training goals and biometrics.

- **`PATCH` Request Body**:
```json
{
  "trainingDirective": "Build lean muscle mass while keeping endurance",
  "weightKg": 75,
  "heightCm": 178,
  "targetWeightKg": 80,
  "dailyCalorieTarget": 2600,
  "dailyProteinTarget": 150,
  "tsomMode": false
}
```
- **Response (`200 OK`)**: `{ "profile": UserProfile }`

---

### 5.2 Workout Intake API

#### `POST /api/workouts/parse-screenshot`
Parses 1 to 5 fitness screenshots (Apple Fitness, Garmin, Strava, Hevy, Strong).

- **Content-Type**: `multipart/form-data`
- **Form Data**:
  - `files` / `file` (`File[]`, Required): 1–5 image files.
  - `save` (`string`, Optional): `"false"` to return preview; `"true"` to save directly.
- **Sample Response**:
```json
{
  "parsed": {
    "date": "2026-11-26",
    "workoutType": "Hypertrophy: Back & Biceps",
    "activeCalories": 380,
    "totalCalories": 460,
    "durationMinutes": 52,
    "avgHeartRate": 138,
    "totalVolumeKg": 8450,
    "muscleGroups": "Back, Biceps",
    "rawSummary": "Upper body pull session: 4 exercises including cable rows and lat pulldowns; 8,450 kg total volume."
  }
}
```

---

#### `GET /api/workouts`, `POST /api/workouts`, `DELETE /api/workouts`
Full CRUD management for saved workout records.
- `GET /api/workouts` &rarr; `{ "workouts": WorkoutLog[] }`
- `POST /api/workouts` &rarr; Creates verified `WorkoutLog`
- `DELETE /api/workouts?id={id}` &rarr; Removes workout log

---

### 5.3 Food & Nutrition API

#### `POST /api/foods/parse`
Evaluates natural language meal description once with Gemini, upserts `FoodItem`, and logs entry.
- **Body**: `{ "description": "1 plate rice with chicken, roasted potatoes and pickle", "mealSlot": "lunch", "date": "2026-11-26" }`
- **Response**: `{ "foodItem": FoodItem, "logEntry": DailyFoodLog }`

#### `POST /api/foods/log-saved`
Zero-AI repeat food logging route.
- **Body**: `{ "foodItemId": 4, "quantity": 1.5, "mealSlot": "dinner", "date": "2026-11-26" }`
- **Response**: `{ "logEntry": DailyFoodLog }`

#### `GET /api/foods`
Retrieves library items with optional `tsomOnly=true` filtering.

---

### 5.4 Strength & Recovery API

#### `GET /api/exercises`
Searches the exercise catalog seeded from an open-source database.
- **Query Params**:
  - `search` (`string`, Optional): Exercise name query (e.g. "cable row", "bench")
  - `muscle` (`string`, Optional): Target muscle group (e.g. "lats", "chest", "quads")
  - `equipment` (`string`, Optional): Equipment type (e.g. "cable", "barbell", "dumbbell")
- **Response (`200 OK`)**:
```json
{
  "exercises": [
    {
      "id": 14,
      "name": "Seated Cable Row",
      "targetMuscle": "lats",
      "secondaryMuscles": "biceps, middle back",
      "category": "strength",
      "equipment": "cable"
    }
  ]
}
```

#### `GET /api/recovery`
Returns the deterministic recovery percentage (0%–100%) for each muscle group based on logged sets and multi-sport duration using the time-decay formula. Zero AI involved.
- **Query Params**: `date` (`string`, Optional, defaults to today)
- **Response (`200 OK`)**:
```json
{
  "lastCalculated": "2026-11-26T21:00:00Z",
  "muscles": {
    "chest": { "recoveryPct": 92, "status": "fresh", "lastTrainedHoursAgo": 54 },
    "lats": { "recoveryPct": 45, "status": "fatigued", "lastTrainedHoursAgo": 14 },
    "shoulders": { "recoveryPct": 78, "status": "recovering", "lastTrainedHoursAgo": 28 },
    "quads": { "recoveryPct": 38, "status": "fatigued", "lastTrainedHoursAgo": 6 },
    "hamstrings": { "recoveryPct": 42, "status": "fatigued", "lastTrainedHoursAgo": 6 },
    "glutes": { "recoveryPct": 85, "status": "fresh", "lastTrainedHoursAgo": 72 },
    "biceps": { "recoveryPct": 55, "status": "recovering", "lastTrainedHoursAgo": 14 },
    "triceps": { "recoveryPct": 88, "status": "fresh", "lastTrainedHoursAgo": 48 },
    "calves": { "recoveryPct": 40, "status": "fatigued", "lastTrainedHoursAgo": 6 },
    "core": { "recoveryPct": 65, "status": "recovering", "lastTrainedHoursAgo": 6 }
  }
}
```

#### `POST /api/recovery/grade`
AI session grader that takes completed sets, current recovery states, and training directive to grade today's training and recommend tomorrow's workout.
- **Body**: `{ "date": "2026-11-26" }`
- **Response (`200 OK`)**:
```json
{
  "sessionGrade": "A-",
  "analysis": "Solid training stimulus. Your 45-minute swimming session created heavy lat and shoulder fatigue, while your lower body (quads, hamstrings, calves) is at 85%+ recovery.",
  "recommendedTomorrow": {
    "focus": "Lower Body Strength",
    "targetMuscles": ["quads", "hamstrings", "calves"],
    "avoidMuscles": ["lats", "shoulders"],
    "suggestedExercises": ["Barbell Back Squat", "Romanian Deadlift", "Standing Calf Raise"]
  }
}
```

---

## 6. Dashboard Interface Architecture

```
+-----------------------------------------------------------------------------------+
| MacroLog                 Dashboard    Workouts    Foods                           |
+-----------------------------------------------------------------------------------+
| TRAINING GOAL & TARGET WEIGHT                                                     |
| Goal:   [ Build muscle while keeping high endurance for running...                ] |
| Current: [ 75 ] kg | Height: [ 178 ] cm | Target: [ 80 ] kg                       |
|                                                                     [ Save goal ]  |
+-----------------------------------------------------------------------------------+
| TODAY'S RATING & GOAL ALIGNMENT                                    Score: 7.5 / 10 |
| +-----------------------------------------+-------------------------------------+ |
| | Stamina & Conditioning: 9.0 / 10        | Strength & Lean Mass: 6.0 / 10      | |
| | 105 min trail run (950 kcal)            | 1,350 kcal remaining today          | |
| +-----------------------------------------+-------------------------------------+ |
| TODAY'S CALORIE TARGET:                                                           |
| Base: 2,500 kcal + Workout Burn: +950 kcal = TARGET TODAY: 3,450 kcal             |
| Advice: "Add a high-carb, 35g+ protein dinner to cover the remaining calorie gap."|
+-----------------------------------------------------------------------------------+
| Workouts Logged: 12      | Active Energy Burned: 4,850 kcal | Food Library: 18    |
+-----------------------------------------------------------------------------------+
| RECENT WORKOUTS                                                                   |
| • Hypertrophy: Back & Biceps   • 2026-11-26 • 8,450 kg volume • 380 kcal • 52 min |
| • Outdoor Trail Run            • 2026-11-25 • 950 active kcal • 105 min           |
+-----------------------------------------------------------------------------------+
```

---

## 7. Token Optimization Strategy

- **Workouts**: Exactly 1 LLM Vision call per intake session, even when 3 screenshots (e.g. cardio top screen + resistance exercises bottom screen) are uploaded.
- **Foods**: Exactly 1 LLM call when a food is novel. All subsequent logs use **zero LLM tokens**.
- **Coaching & Daily Rating**: Calorie scaling (`baseline + activeBurn`) runs deterministically on the server. Gemini only runs when workouts or meals have been logged for the day.

---

## 8. Code-to-Azure Deployment & Request Flow

Every push or merged PR to `main` builds the Next.js app in GitHub Actions, ships a zip package to Azure App Service, runs database migrations against persistent storage, and serves requests over HTTPS behind `macrolog.dev`.

### 8.1 High-Level Code -> CI/CD -> Production Flow

```mermaid
flowchart LR
    subgraph Dev ["1. Local & GitHub"]
        Code["Code changes on feature branch"]
        PR["Pull Request -> merge to main"]
        Code --> PR
    end

    subgraph CI ["2. GitHub Actions (.github/workflows/azure-webapp.yml)"]
        Install["npm ci + prisma generate"]
        Build["npm run build (.next output)"]
        Zip["zip -q -r deploy.zip (.next, app, prisma, scripts, node_modules)"]
        Deploy["azure/webapps-deploy@v3 (via AZURE_WEBAPP_PUBLISH_PROFILE)"]
        PR --> Install --> Build --> Zip --> Deploy
    end

    subgraph Azure ["3. Azure App Service (Linux B1, Node 24 LTS)"]
        Extract["Unzip to /home/site/wwwroot"]
        Start["Startup Command: bash scripts/azure-start.sh"]
        Migrate["prisma migrate deploy + seed.ts --if-empty"]
        Server["next start on 0.0.0.0:PORT"]
        Disk[("Persistent /home Storage: /home/data/macrolog.db")]
        Deploy --> Extract --> Start --> Migrate --> Server
        Migrate --> Disk
        Server <--> Disk
    end

    subgraph Edge ["4. DNS, TLS & Auth Gate"]
        DNS["Cloudflare DNS (macrolog.dev A -> Azure IP)"]
        TLS["Azure SNI SSL Cert (CN=macrolog.dev)"]
        Proxy["proxy.ts (HMAC session cookie or webhook secret)"]
        OAuth["Google OAuth 2.0 (/api/auth/google -> OWNER_EMAIL check)"]
        User["User (Mac / iPhone Safari)"]
        User --> DNS --> TLS --> Proxy
        Proxy -->|No cookie| OAuth --> Proxy
        Proxy -->|Valid cookie| Server
    end
```

### 8.2 Build & Packaging (`.github/workflows/azure-webapp.yml`)
1. Triggered automatically on push to `main` (or manual `workflow_dispatch`).
2. **Build job (`ubuntu-latest`, Node 24.x):**
   - Runs `npm ci` and `npx prisma generate --config prisma7.config.ts` (generates Prisma Client into `app/generated/prisma`).
   - Runs `npm run build` to compile Next.js 16 App Router routes and static assets into `.next`.
   - Bundles `.next`, `public`, `prisma`, `scripts`, `app`, configs, and `node_modules` into a single `deploy.zip` so dotfiles (`.next`, `node_modules/.bin`, `node_modules/.prisma`) are preserved across GitHub artifact transfer.
3. **Deploy job:** Downloads `deploy.zip` and pushes it to the `macrolog` Azure Web App via `azure/webapps-deploy@v3` using the `AZURE_WEBAPP_PUBLISH_PROFILE` repository secret.

### 8.3 Container Boot & Database Persistence (`scripts/azure-start.sh`)
- Azure App Service mounts persistent `/home` storage across restarts and redeployments when `WEBSITES_ENABLE_APP_SERVICE_STORAGE=true`.
- On container startup, Azure executes `bash scripts/azure-start.sh`, which runs Node directly against local `node_modules` entrypoints (no `npx`/symlink dependency):
  1. Ensures the parent directory for `DATABASE_PATH` (`/home/data/macrolog.db`) exists.
  2. Applies any pending schema migrations (`node ./node_modules/prisma/build/index.js migrate deploy --config prisma7.config.ts`).
  3. Seeds the 887-exercise catalog once if the table is empty (`node ./node_modules/tsx/dist/cli.mjs prisma/seed.ts --if-empty`).
  4. Starts Next.js (`exec node ./node_modules/next/dist/bin/next start -p "${PORT:-8080}" -H 0.0.0.0`).
- Runtime SQLite reads/writes connect via `@prisma/adapter-libsql` with `PRAGMA journal_mode = WAL`, `busy_timeout = 5000`, and `foreign_keys = ON`.

### 8.4 Custom Domain, TLS & Auth Boundary
- **DNS (`macrolog.dev` on Cloudflare):** `A @` points to Azure's inbound IP (`DNS only` so Azure handles TLS directly) plus `TXT asuid` for domain ownership verification.
- **TLS Termination:** Azure App Service binds a Managed Certificate (`SNI SSL`) for `macrolog.dev`, terminating HTTPS at the Azure edge and forwarding `x-forwarded-proto` and `x-forwarded-host` to Next.js.
- **Request Gate (`proxy.ts`):**
  - Blocks all unauthenticated page and `/api/*` requests (pages redirect `307` to `/login`; API routes return `401`).
  - Public auth endpoints (`/login`, `/api/auth/google`, `/api/auth/google/callback`, `/api/auth/logout`, `/api/auth/login`) stay reachable without a session cookie.
  - `/api/workouts/import-health` accepts either an authenticated browser session cookie or a valid `x-webhook-secret` header matching `HEALTH_WEBHOOK_SECRET`.
- **Owner-Only Google OAuth 2.0:** `/api/auth/google` sets a random `HttpOnly` CSRF `state` cookie and redirects to Google using `getPublicOrigin(req)` (`https://macrolog.dev/api/auth/google/callback`). The callback verifies the `state`, exchanges the authorization code, verifies `email_verified`, checks `OWNER_EMAIL`, and sets a 30-day HMAC-SHA256 signed `HttpOnly` `macrolog_session` cookie.

### 8.5 Deployment Environment Variables

| Location | Variable | Purpose |
|---|---|---|
| GitHub Secrets | `AZURE_WEBAPP_PUBLISH_PROFILE` | Deploy credentials for `azure/webapps-deploy@v3` |
| Azure App Settings | `DATABASE_PATH` | Persistent SQLite file path (`/home/data/macrolog.db`) |
| Azure App Settings | `WEBSITES_ENABLE_APP_SERVICE_STORAGE` | `true` — persists `/home` across deployments/restarts |
| Azure App Settings | `GEMINI_API_KEY` | Server-side Google Gemini API key |
| Azure App Settings | `GEMINI_MODEL` | Optional model ID override |
| Azure App Settings | `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Google OAuth 2.0 Web Client credentials |
| Azure App Settings | `OWNER_EMAIL` | Allowed Google account email(s) |
| Azure App Settings | `AUTH_SECRET` | HMAC secret for signing `macrolog_session` cookies |
| Azure App Settings | `HEALTH_WEBHOOK_SECRET` | Shared secret for automated `/api/workouts/import-health` requests |

---

## 9. Apple Watch -> iPhone Sync Webhook Architecture

Apple does not expose a web API for Apple Health/Fitness; HealthKit data stays encrypted on-device. MacroLog uses a **push webhook** at `/api/workouts/import-health` so native iOS apps (`ios/MacroLogSync`) can push structured workouts directly into the Azure SQLite database without screenshots or App Store distribution.

### 9.1 End-to-End Sequence (Watch -> iPhone -> Webhook -> Downstream Features)

```mermaid
sequenceDiagram
    autonumber
    actor User as User (iPhone after workout)
    participant HealthKit as Apple HealthKit (on iPhone)
    participant iOSApp as MacroLogSync App (SwiftUI)
    participant Proxy as proxy.ts (macrolog.dev edge gate)
    participant Webhook as /api/workouts/import-health
    participant DB as SQLite (/home/data/macrolog.db)

    Note over User,HealthKit: Apple Watch syncs finished swim/run/workout into HealthKit
    User->>iOSApp: Opens app & taps "Sync New"
    iOSApp->>HealthKit: Query HKWorkout + workoutEvents + HR + strokeCount
    HealthKit-->>iOSApp: Workouts with swim laps (strokes, rest, distance) & run splits
    iOSApp->>iOSApp: Load HEALTH_WEBHOOK_SECRET from iOS Keychain
    iOSApp->>Proxy: POST https://macrolog.dev/api/workouts/import-health (Header: x-webhook-secret)
    Proxy->>Proxy: timingSafeEqual(x-webhook-secret, HEALTH_WEBHOOK_SECRET)
    alt Secret invalid & no browser cookie
        Proxy-->>iOSApp: 401 Unauthorized
    else Authorized
        Proxy->>Webhook: Forward request to Next.js Route Handler
        Webhook->>Webhook: normalizeHealthJsonPayload() (or parseAppleHealthXml())
        loop For each workout in payload
            Webhook->>DB: Check externalId (UUID) or matching apple_health workout
            alt Already imported
                Webhook->>Webhook: skippedCount += 1 (no duplicate row)
            else New workout
                Webhook->>DB: Create WorkoutLog + nested WorkoutLap[] / WorkoutSplit[]
            end
        end
        DB-->>Webhook: Saved records
        Webhook-->>iOSApp: 201 Created { importedCount, skippedCount }
    end
```

### 9.2 How the Webhook Plugs Into Every Downstream Feature

Once `/api/workouts/import-health` writes a `WorkoutLog` (and its `WorkoutLap` / `WorkoutSplit` rows) to SQLite, nothing else needs to be manually triggered — every MacroLog feature reads directly from those tables:

```mermaid
flowchart LR
    Ingest["POST /api/workouts/import-health"] --> DB[("WorkoutLog + WorkoutLap + WorkoutSplit")]

    DB -->|"activeCalories + durationMinutes"| Coach["Dashboard (/api/coach & /api/recommend)<br/>Raises today's calorie target & scores day"]
    DB -->|"workoutType + durationMinutes"| Recovery["Muscle Recovery (/api/recovery)<br/>Maps swim/run/soccer/tennis to fatigue %"]
    DB -->|"WorkoutLap[] & WorkoutSplit[]"| Sports["Sport Coaches (/api/sports/grade)<br/>30d/90d pace & stroke trends -> Gemini drills"]
    DB -->|"WorkoutLap[]"| LapsEdit["/workouts Swim Stroke Editor<br/>Override Watch stroke misdetections"]
    DB -->|"Daily totals"| Cal["/calendar (/api/calendar)<br/>Monthly workout dots & calorie adherence"]
```

### 9.3 Auth Model: Why `x-webhook-secret` Exists Alongside Google Sign-In
- **Browser requests (`macrolog.dev` pages & UI APIs):** Authenticated via the Google OAuth `macrolog_session` cookie (`HttpOnly`, HMAC-SHA256 signed).
- **iPhone app requests (`POST /api/workouts/import-health`):** An iOS Swift app making background/URLSession calls does not carry a Safari browser cookie. Instead, `proxy.ts` and `import-health/route.ts` accept an `x-webhook-secret` header checked against Azure's `HEALTH_WEBHOOK_SECRET` with constant-time string comparison.
- **Health check endpoint (`GET /api/workouts/import-health`):** Returns `200 { ok: true, status: "ready" }` only when a valid `x-webhook-secret` or browser session cookie is supplied, powering the **Test Connection** button inside `MacroLogSync`.

### 9.4 Duplicate Prevention (`externalId`)
- `MacroLogSync` sends each workout's immutable Apple Health `HKWorkout.uuid.uuidString` as `externalId` (stored as a unique column on `WorkoutLog`).
- Tapping **Sync New** or **Sync All** repeatedly safely skips any workout whose `externalId` (or matching `source + date + workoutType + durationMinutes + activeCalories`) already exists in SQLite and reports `skippedCount`.

---

## 10. Scoring & Matching Mechanisms

MacroLog separates deterministic scoring/matching from LLM generation: catalog resolution and physiological recovery use deterministic algorithms in TypeScript, while qualitative coaching ratings use structured Gemini schemas.

### 10.1 Exercise Catalog Matching & Token-Overlap Scoring (`app/lib/workout-sets.ts`)

When sets are parsed via `POST /api/workouts/[id]/sets` (from Gemini extraction or the `setsxreps` regex fallback), `findBestCatalogExercise(rawName)` deterministically resolves each exercise string to an `Exercise` row across all 887 seeded exercises using a three-tier cascade:

```mermaid
flowchart TD
    In["Raw exercise name (normalized lowercase)"] --> T1{"Tier 1: Exact match<br/>e.name === query"}
    T1 -->|Hit| Match["Return matched Exercise"]
    T1 -->|Miss| T2{"Tier 2: Substring match<br/>e.name.includes(query) or<br/>query.includes(e.name)"}
    T2 -->|Hit| Match
    T2 -->|Miss| T3["Tier 3: Tokenize query<br/>(alphanumeric tokens length >= 2)"]
    T3 --> Loop["Score every Exercise:<br/>score += 1 per matching token"]
    Loop --> Best{"bestScore > 0?"}
    Best -->|Yes| Match
    Best -->|No| Null["Return null (skip uncataloged item)"]
```

#### Scoring Implementation (`findBestCatalogExercise`)
```ts
const query = rawName.trim().toLowerCase();

// Tier 1: Exact match
const exact = allExercises.find((e) => e.name.toLowerCase() === query);
if (exact) return exact;

// Tier 2: Bidirectional substring match
const substring = allExercises.find(
  (e) =>
    e.name.toLowerCase().includes(query) ||
    query.includes(e.name.toLowerCase())
);
if (substring) return substring;

// Tier 3: Overlapping token score
const queryTokens = query
  .replace(/[^a-z0-9\s]/g, " ")
  .split(/\s+/)
  .filter((t) => t.length >= 2);

let bestScore = 0;
let bestExercise = null;
for (const ex of allExercises) {
  const exLower = ex.name.toLowerCase();
  let score = 0;
  for (const token of queryTokens) {
    if (exLower.includes(token)) score += 1;
  }
  if (score > bestScore) {
    bestScore = score;
    bestExercise = ex;
  }
}
return bestScore > 0 ? bestExercise : null;
```

- **Why three tiers exist:** Exact/substring tiers short-circuit cleanly for canonical names (e.g., `"Pushups"`), while Tier 3 rescues reordered or abbreviated freeform names (e.g., `"incline db bench press"` matching `"Incline Dumbbell Press"` via overlapping tokens `"incline"`, `"press"`).
- **Tie-breaking & limits:** Tokens shorter than 2 characters are ignored to avoid single-letter noise; `strict >` keeps the first catalog row on a tie (sorted by table order / ID).
- **Post-match rollup (`syncWorkoutVolumeAndMuscles`):** Once matched `WorkoutExerciseSet` rows are inserted, total lifted volume ($\sum \text{sets} \times \text{reps} \times \text{weightKg}$) and distinct `targetMuscle` labels are recomputed onto the parent `WorkoutLog`.

### 10.2 Deterministic Muscle Recovery Scoring (`app/lib/recovery.ts`)

Muscle readiness percentages (`0%–100%`) are computed deterministically over the trailing 10-day window using an exponential time-decay curve ($\tau = 24\text{h}$):

$$\text{Recovery \%} = \operatorname{clamp}_{[0, 100]}\!\left(100 - \sum \text{BaseLoad} \cdot e^{-\Delta t / 24}\right)$$

- **Attached gym sets (`WorkoutExerciseSet`):** Primary muscle load = $\text{sets} \times 12$; secondary muscle load = $\text{sets} \times 4.5$ (plus sub-head attribution such as `front_delts`, `upper_chest`, `triceps_long_head`).
- **Multi-sport sessions (without attached sets):** Duration scales $\text{units} = \min(7, \max(1, \text{durationMinutes} / 15))$ and applies sport-specific muscle weights $\times 11$ (e.g., swimming → lats/shoulders/core; soccer → quads/hamstrings/calves/glutes).
- **Generic tagged fallback:** Sessions with only `muscleGroups` apply a base load of `36` per muscle.
- **Status thresholds:** `>= 80%` = **fresh**, `50%–79%` = **recovering**, `< 50%` = **fatigued**.

### 10.3 Daily Coaching Alignment Scores (`POST /api/coach`)

Qualitative daily scores (`overallRating`, `staminaScore`, `hypertrophyScore` from `1.0` to `10.0`) are produced by Gemini against deterministic intake/burn inputs (`adjustedCalorieTarget = baselineCalories + activeBurn`) and active goals. These scores evaluate goal alignment and nutrition sufficiency rather than replacing deterministic recovery percentages.

