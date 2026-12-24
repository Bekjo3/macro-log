-- Fix chest sub-region classification for standing cable crossovers
UPDATE "Exercise"
SET "subRegion" = 'upper_chest'
WHERE "name" = 'Low Cable Crossover' AND "targetMuscle" = 'chest';

UPDATE "Exercise"
SET "subRegion" = 'lower_chest'
WHERE "name" = 'Cable Crossover' AND "targetMuscle" = 'chest';

-- Add explicit unambiguous entries for common cable/machine variations
INSERT OR IGNORE INTO "Exercise" (
  "name",
  "targetMuscle",
  "subRegion",
  "secondaryMuscles",
  "category",
  "equipment",
  "level",
  "mechanic",
  "force",
  "instructions"
) VALUES
(
  'Low-to-High Cable Fly',
  'chest',
  'upper_chest',
  'shoulders',
  'strength',
  'cable',
  'intermediate',
  'isolation',
  'push',
  'Set both cable pulleys to the lowest position and step forward into a staggered stance.
With a slight bend in your elbows, sweep your hands upward and together in front of your upper chest/collarbone.
Pause briefly at peak contraction, then lower slowly under control back to the starting stretch.'
),
(
  'High-to-Low Cable Fly',
  'chest',
  'lower_chest',
  'shoulders',
  'strength',
  'cable',
  'intermediate',
  'isolation',
  'push',
  'Set both cable pulleys above head height and step forward with a slight forward torso lean.
Keep a slight bend in your elbows and pull your hands downward and together in front of your lower chest/upper abs.
Squeeze the lower pecs at the bottom, then return slowly under control until you feel a chest stretch.'
),
(
  'Machine Chest Press',
  'chest',
  'mid_chest',
  'shoulders, triceps',
  'strength',
  'machine',
  'beginner',
  'compound',
  'push',
  'Adjust the seat so the handles line up across your mid-chest and plant your feet firmly on the floor.
Press the handles forward until your elbows are nearly extended without locking out.
Lower slowly until the handles return near chest height under control.'
),
(
  'High-Foot Leg Press (Hamstrings & Glutes)',
  'hamstrings',
  'hamstrings',
  'glutes, quads',
  'strength',
  'machine',
  'beginner',
  'compound',
  'push',
  'Place your feet high and slightly wider on the leg press platform to shift emphasis onto your hamstrings and glutes.
Release the safeties and lower the sled slowly while keeping your lower back pressed flat against the pad.
Drive through your heels back up without locking your knees.'
),
(
  'Dumbbell Preacher Curl',
  'biceps',
  'biceps_brachialis_peak',
  'forearms',
  'strength',
  'dumbbell',
  'beginner',
  'isolation',
  'pull',
  'Rest the back of your upper arm flat against the preacher pad with your armpit snug against the top edge.
Curl the dumbbell upward smoothly while keeping your shoulder and elbow fixed against the pad.
Lower slowly under control to a nearly full stretch.'
);
