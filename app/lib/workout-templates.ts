export interface TemplateExerciseItem {
  exerciseName: string;
  focusLabel: string;
  sets: number;
  reps: number;
  defaultWeightKg?: number | null;
}

export interface WorkoutTemplate {
  id: "push" | "pull" | "legs";
  label: string;
  subtitle: string;
  exercises: TemplateExerciseItem[];
}

export const WORKOUT_TEMPLATES: WorkoutTemplate[] = [
  {
    id: "push",
    label: "Day 1 — Push",
    subtitle: "Chest, Shoulders, Triceps",
    exercises: [
      {
        exerciseName: "Machine Chest Press",
        focusLabel: "Mid chest",
        sets: 3,
        reps: 10,
      },
      {
        exerciseName: "Low-to-High Cable Fly",
        focusLabel: "Upper chest",
        sets: 3,
        reps: 12,
      },
      {
        exerciseName: "High-to-Low Cable Fly",
        focusLabel: "Lower chest",
        sets: 3,
        reps: 12,
      },
      {
        exerciseName: "Leverage Shoulder Press",
        focusLabel: "Front delts",
        sets: 3,
        reps: 10,
      },
      {
        exerciseName: "Cable Seated Lateral Raise",
        focusLabel: "Side delts",
        sets: 3,
        reps: 12,
      },
      {
        exerciseName: "Triceps Pushdown",
        focusLabel: "Triceps",
        sets: 3,
        reps: 12,
      },
    ],
  },
  {
    id: "pull",
    label: "Day 2 — Pull",
    subtitle: "Back, Rear Delts, Biceps",
    exercises: [
      {
        exerciseName: "Wide-Grip Lat Pulldown",
        focusLabel: "Lats",
        sets: 3,
        reps: 10,
      },
      {
        exerciseName: "Seated Cable Rows",
        focusLabel: "Mid back",
        sets: 3,
        reps: 10,
      },
      {
        exerciseName: "One-Arm Dumbbell Row",
        focusLabel: "Mid back / lats (each arm)",
        sets: 3,
        reps: 10,
      },
      {
        exerciseName: "Straight-Arm Pulldown",
        focusLabel: "Lats",
        sets: 3,
        reps: 12,
      },
      {
        exerciseName: "Cable Rear Delt Fly",
        focusLabel: "Rear delts",
        sets: 3,
        reps: 12,
      },
      {
        exerciseName: "Dumbbell Preacher Curl",
        focusLabel: "Biceps",
        sets: 3,
        reps: 10,
      },
    ],
  },
  {
    id: "legs",
    label: "Day 3 — Legs & Core",
    subtitle: "Quads, Hamstrings, Calves, Core",
    exercises: [
      {
        exerciseName: "Leg Press",
        focusLabel: "Quads (standard placement)",
        sets: 3,
        reps: 10,
      },
      {
        exerciseName: "High-Foot Leg Press (Hamstrings & Glutes)",
        focusLabel: "Hamstrings / glutes",
        sets: 3,
        reps: 10,
      },
      {
        exerciseName: "Calf Press On The Leg Press Machine",
        focusLabel: "Calves",
        sets: 3,
        reps: 15,
      },
      {
        exerciseName: "Hanging Leg Raise",
        focusLabel: "Abs",
        sets: 3,
        reps: 12,
      },
      {
        exerciseName: "Dips - Chest Version",
        focusLabel: "Lower chest / triceps",
        sets: 3,
        reps: 10,
      },
      {
        exerciseName: "Air Bike",
        focusLabel: "Abs",
        sets: 2,
        reps: 50,
      },
      {
        exerciseName: "Crunches",
        focusLabel: "Abs",
        sets: 2,
        reps: 10,
      },
    ],
  },
];
