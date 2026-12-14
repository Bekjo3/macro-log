export interface SeedExercise {
  name: string;
  targetMuscle: string;
  secondaryMuscles?: string;
  category: "strength" | "bodyweight" | "cardio";
  equipment: "barbell" | "dumbbell" | "cable" | "machine" | "bodyweight" | "kettlebell";
}

export const EXERCISE_CATALOG: SeedExercise[] = [
  // Chest
  { name: "Barbell Bench Press", targetMuscle: "chest", secondaryMuscles: "triceps, shoulders", category: "strength", equipment: "barbell" },
  { name: "Barbell Incline Bench Press", targetMuscle: "chest", secondaryMuscles: "shoulders, triceps", category: "strength", equipment: "barbell" },
  { name: "Dumbbell Bench Press", targetMuscle: "chest", secondaryMuscles: "triceps, shoulders", category: "strength", equipment: "dumbbell" },
  { name: "Dumbbell Incline Bench Press", targetMuscle: "chest", secondaryMuscles: "shoulders, triceps", category: "strength", equipment: "dumbbell" },
  { name: "Dumbbell Chest Fly", targetMuscle: "chest", secondaryMuscles: "shoulders", category: "strength", equipment: "dumbbell" },
  { name: "Cable Chest Fly", targetMuscle: "chest", secondaryMuscles: "shoulders", category: "strength", equipment: "cable" },
  { name: "Machine Chest Press", targetMuscle: "chest", secondaryMuscles: "triceps, shoulders", category: "strength", equipment: "machine" },
  { name: "Pec Deck Fly", targetMuscle: "chest", secondaryMuscles: "shoulders", category: "strength", equipment: "machine" },
  { name: "Push-Up", targetMuscle: "chest", secondaryMuscles: "triceps, shoulders, core", category: "bodyweight", equipment: "bodyweight" },
  { name: "Chest Dip", targetMuscle: "chest", secondaryMuscles: "triceps, shoulders", category: "bodyweight", equipment: "bodyweight" },

  // Back (Lats & Middle Back)
  { name: "Lat Pulldown", targetMuscle: "lats", secondaryMuscles: "biceps, middle_back", category: "strength", equipment: "cable" },
  { name: "Close-Grip Lat Pulldown", targetMuscle: "lats", secondaryMuscles: "biceps", category: "strength", equipment: "cable" },
  { name: "Straight-Arm Cable Pulldown", targetMuscle: "lats", secondaryMuscles: "core", category: "strength", equipment: "cable" },
  { name: "Pull-Up", targetMuscle: "lats", secondaryMuscles: "biceps, middle_back, core", category: "bodyweight", equipment: "bodyweight" },
  { name: "Chin-Up", targetMuscle: "lats", secondaryMuscles: "biceps", category: "bodyweight", equipment: "bodyweight" },
  { name: "Seated Cable Row", targetMuscle: "middle_back", secondaryMuscles: "lats, biceps", category: "strength", equipment: "cable" },
  { name: "Barbell Bent-Over Row", targetMuscle: "middle_back", secondaryMuscles: "lats, biceps, core", category: "strength", equipment: "barbell" },
  { name: "Single-Arm Dumbbell Row", targetMuscle: "lats", secondaryMuscles: "middle_back, biceps", category: "strength", equipment: "dumbbell" },
  { name: "Chest-Supported Machine Row", targetMuscle: "middle_back", secondaryMuscles: "lats, biceps", category: "strength", equipment: "machine" },
  { name: "T-Bar Row", targetMuscle: "middle_back", secondaryMuscles: "lats, biceps", category: "strength", equipment: "machine" },
  { name: "Cable Face Pull", targetMuscle: "shoulders", secondaryMuscles: "middle_back", category: "strength", equipment: "cable" },
  { name: "Back Extension", targetMuscle: "middle_back", secondaryMuscles: "glutes, hamstrings", category: "bodyweight", equipment: "bodyweight" },

  // Shoulders
  { name: "Barbell Overhead Press", targetMuscle: "shoulders", secondaryMuscles: "triceps, core", category: "strength", equipment: "barbell" },
  { name: "Dumbbell Shoulder Press", targetMuscle: "shoulders", secondaryMuscles: "triceps", category: "strength", equipment: "dumbbell" },
  { name: "Machine Shoulder Press", targetMuscle: "shoulders", secondaryMuscles: "triceps", category: "strength", equipment: "machine" },
  { name: "Dumbbell Lateral Raise", targetMuscle: "shoulders", category: "strength", equipment: "dumbbell" },
  { name: "Cable Lateral Raise", targetMuscle: "shoulders", category: "strength", equipment: "cable" },
  { name: "Dumbbell Rear Delt Fly", targetMuscle: "shoulders", secondaryMuscles: "middle_back", category: "strength", equipment: "dumbbell" },
  { name: "Arnold Press", targetMuscle: "shoulders", secondaryMuscles: "triceps", category: "strength", equipment: "dumbbell" },

  // Biceps & Forearms
  { name: "Barbell Bicep Curl", targetMuscle: "biceps", secondaryMuscles: "forearms", category: "strength", equipment: "barbell" },
  { name: "Dumbbell Bicep Curl", targetMuscle: "biceps", secondaryMuscles: "forearms", category: "strength", equipment: "dumbbell" },
  { name: "Dumbbell Hammer Curl", targetMuscle: "biceps", secondaryMuscles: "forearms", category: "strength", equipment: "dumbbell" },
  { name: "Cable Bicep Curl", targetMuscle: "biceps", secondaryMuscles: "forearms", category: "strength", equipment: "cable" },
  { name: "Preacher Curl Machine", targetMuscle: "biceps", secondaryMuscles: "forearms", category: "strength", equipment: "machine" },
  { name: "Incline Dumbbell Curl", targetMuscle: "biceps", category: "strength", equipment: "dumbbell" },
  { name: "Wrist Curl", targetMuscle: "forearms", category: "strength", equipment: "dumbbell" },

  // Triceps
  { name: "Cable Tricep Pushdown", targetMuscle: "triceps", category: "strength", equipment: "cable" },
  { name: "Rope Tricep Pushdown", targetMuscle: "triceps", category: "strength", equipment: "cable" },
  { name: "Overhead Cable Tricep Extension", targetMuscle: "triceps", category: "strength", equipment: "cable" },
  { name: "Skull Crusher", targetMuscle: "triceps", secondaryMuscles: "forearms", category: "strength", equipment: "barbell" },
  { name: "Dumbbell Overhead Tricep Extension", targetMuscle: "triceps", category: "strength", equipment: "dumbbell" },
  { name: "Close-Grip Bench Press", targetMuscle: "triceps", secondaryMuscles: "chest, shoulders", category: "strength", equipment: "barbell" },
  { name: "Tricep Dip Machine", targetMuscle: "triceps", secondaryMuscles: "chest", category: "strength", equipment: "machine" },

  // Quads
  { name: "Barbell Back Squat", targetMuscle: "quads", secondaryMuscles: "glutes, hamstrings, core", category: "strength", equipment: "barbell" },
  { name: "Barbell Front Squat", targetMuscle: "quads", secondaryMuscles: "glutes, core", category: "strength", equipment: "barbell" },
  { name: "Leg Press", targetMuscle: "quads", secondaryMuscles: "glutes, hamstrings", category: "strength", equipment: "machine" },
  { name: "Hack Squat", targetMuscle: "quads", secondaryMuscles: "glutes", category: "strength", equipment: "machine" },
  { name: "Leg Extension", targetMuscle: "quads", category: "strength", equipment: "machine" },
  { name: "Dumbbell Bulgarian Split Squat", targetMuscle: "quads", secondaryMuscles: "glutes, hamstrings", category: "strength", equipment: "dumbbell" },
  { name: "Dumbbell Goblet Squat", targetMuscle: "quads", secondaryMuscles: "glutes, core", category: "strength", equipment: "dumbbell" },
  { name: "Walking Lunge", targetMuscle: "quads", secondaryMuscles: "glutes, hamstrings", category: "strength", equipment: "dumbbell" },

  // Hamstrings & Glutes
  { name: "Barbell Deadlift", targetMuscle: "hamstrings", secondaryMuscles: "glutes, middle_back, forearms, core", category: "strength", equipment: "barbell" },
  { name: "Romanian Deadlift", targetMuscle: "hamstrings", secondaryMuscles: "glutes, middle_back", category: "strength", equipment: "barbell" },
  { name: "Dumbbell Romanian Deadlift", targetMuscle: "hamstrings", secondaryMuscles: "glutes", category: "strength", equipment: "dumbbell" },
  { name: "Seated Leg Curl", targetMuscle: "hamstrings", category: "strength", equipment: "machine" },
  { name: "Lying Leg Curl", targetMuscle: "hamstrings", category: "strength", equipment: "machine" },
  { name: "Barbell Hip Thrust", targetMuscle: "glutes", secondaryMuscles: "hamstrings", category: "strength", equipment: "barbell" },
  { name: "Hip Abduction Machine", targetMuscle: "glutes", category: "strength", equipment: "machine" },
  { name: "Kettlebell Swing", targetMuscle: "glutes", secondaryMuscles: "hamstrings, core, shoulders", category: "strength", equipment: "kettlebell" },

  // Calves
  { name: "Standing Calf Raise", targetMuscle: "calves", category: "strength", equipment: "machine" },
  { name: "Seated Calf Raise", targetMuscle: "calves", category: "strength", equipment: "machine" },
  { name: "Leg Press Calf Raise", targetMuscle: "calves", category: "strength", equipment: "machine" },

  // Core
  { name: "Cable Crunch", targetMuscle: "core", category: "strength", equipment: "cable" },
  { name: "Hanging Leg Raise", targetMuscle: "core", secondaryMuscles: "forearms", category: "bodyweight", equipment: "bodyweight" },
  { name: "Plank", targetMuscle: "core", secondaryMuscles: "shoulders", category: "bodyweight", equipment: "bodyweight" },
  { name: "Ab Crunch Machine", targetMuscle: "core", category: "strength", equipment: "machine" },
  { name: "Russian Twist", targetMuscle: "core", category: "bodyweight", equipment: "bodyweight" },
];
