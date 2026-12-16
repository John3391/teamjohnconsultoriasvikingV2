export type Modality =
  | 'Powerlifting'
  | 'Fisiculturismo'
  | 'LPO'
  | 'Hipertrofia'
  | 'Funcional'
  | 'Emagrecimento'
  | 'Crossfit';
export type PowerliftingDivision = 'raw_joelheira' | 'raw_faixa' | 'equipado';
export type ExerciseEquipmentTag =
  | 'sem_acessorios'
  | 'raw_joelheira'
  | 'raw_faixa'
  | 'faixa_treino'
  | 'alcas_baixas'
  | 'equipado_completo'
  | 'camisa_supino'
  | 'board_press';
export type PhaseType = 'Acumulação' | 'Intensificação' | 'Realização' | 'Deload';
export type LiftName = 'Agachamento' | 'Supino' | 'Terra' | string;
export type MuscleGroup =
  | 'Pernas'
  | 'Peito'
  | 'Costas'
  | 'Ombros'
  | 'Braços'
  | 'Core'
  | 'Cardio'
  | 'Mobilidade'
  | 'RPG';
export type MobilityPrescriptionMode = 'reps' | 'isometria';
export type StretchType = 'dinamico' | 'estatico';
export type RpgChain =
  | 'cadeia_mestra'
  | 'cadeia_anterior'
  | 'cadeia_posterior'
  | 'cervical'
  | 'lombopelvica';
export type PaymentPlan = 'Mensal' | 'Trimestral' | 'Semestral' | 'Anual';
export type PaymentMethod = 'Pix' | 'Cartão' | 'Dinheiro' | 'Transferência';

export type TrainingMethodology =
  | 'Tradicional'
  | 'Drop Set'
  | 'Cluster Set'
  | 'Rest-Pause'
  | 'Myo-Reps'
  | 'Top Set + Back-off'
  | 'Bi-Set / Super-Set'
  | 'Tri-Set'
  | 'Pré-Exaustão'
  | 'AMRAP'
  | 'Tempo Controlado'
  | 'Pausa Isométrica'
  | 'Wave Loading';

export interface BackOffSet {
  k: number; // weight kg
  n: number; // reps
  sets?: number; // number of back-off sets
  dropPct?: number; // % reduction from top set (e.g. 12 for -12%)
  manualKg?: boolean; // true if coach manually set a fixed back-off load
}

export interface SetFailure {
  n: number; // reps achieved
  k: number; // weight kg
  e: number; // estimated 1RM calculated
  t: number; // target reps
  ap?: number; // 1RM applied
  setIndex?: number; // Index of failed working set (0-based)
  date?: string; // ISO date of recorded failure
}

export interface ExerciseFeedback {
  t: string; // Feedback text from student
  d: string; // YYYY-MM-DD
}

export interface PairedMethodExercise {
  n: string; // Exercise name
  sr?: string; // Sets x Reps (e.g. '3x12')
  k?: number; // Target/recorded load (kg)
  videoUrl?: string; // Optional direct video/tutorial URL
}

export interface ExerciseSetItem {
  d: string; // Workout label (e.g. 'A', 'B', 'C', 'Seg', 'Qua')
  n: string; // Exercise name
  sr: string; // Sets x Reps string (e.g. '5x5', '3x30s', '20min')
  p: number; // % 1RM
  k: number; // Manual weight kg
  r: number; // RPE
  rmRef?: string; // Linked 1RM lift name (e.g. 'Agachamento', 'Agachamento (Faixa)', 'Supino (Equipado)', 'manual')
  rmFactor?: number; // Optional variation multiplier against base 1RM (e.g. 0.85 for SSB)
  equip?: ExerciseEquipmentTag | string; // Equipment mode for this exercise (Raw Joelheira, Faixa de Joelho, Equipado, etc.)
  method?: TrainingMethodology | string; // Execution methodology
  methodDetail?: string; // Specific protocol note (e.g. '2 drops de -20% sem descanso')
  methodPair?: string; // Paired exercise name(s) summary for Bi-Set / Super-Set / Tri-Set / Pré-Exaustão
  methodPairs?: PairedMethodExercise[]; // Structured 2nd & 3rd paired exercises with sets, reps, load (kg), and video link
  progression?: string; // Coach or automatic progression guidance for this exercise
  mobilityMode?: MobilityPrescriptionMode; // 'reps' (Séries/Repetições) or 'isometria' (Tempo isométrico)
  stretchType?: StretchType; // 'dinamico' (Alongamento Dinâmico) or 'estatico' (Alongamento Estático)
  rpgChain?: RpgChain; // RPG postural chain for injury treatment and reeducation
  restSec?: number; // Custom rest time in seconds between sets for this exercise
  wu?: number; // 1 if warmup enabled
  wl?: [number, number][]; // Warmup sets array [kg, reps]
  wlCustom?: boolean; // true if coach manually edited/added warmup loads or reps
  dn?: Record<string, boolean>; // Done status per set key ('s0', 'w0', 'b0')
  dnPairs?: Record<string, boolean>; // Done status per paired exercise set key ('p0_s0', 'p1_s1', etc.)
  actualRestSec?: Record<string, number>; // Actual measured rest time in seconds per paired set key
  lastSetTimestamp?: number; // Last set completion timestamp in ms
  rpe?: Record<string, number>; // Registered perceived RPE per set key ('s0': 8.5, 'w0': 6, etc.)
  fp?: number | null; // Failed set index
  fl?: SetFailure | null;
  bo?: BackOffSet | null;
  ku?: string; // Date updated by student
  fin?: string | null; // ISO date when this exercise was finalized
  fb?: ExerciseFeedback | null; // Student feedback on this exercise
  fbn?: number; // 1 if unread student feedback for coach
  fr?: string; // Coach reply to student feedback
  actualSets?: number; // Actual sets performed/adjusted by student
  actualReps?: number; // Actual reps performed/adjusted by student
  actualLoadKg?: number; // Actual weight lifted by student (especially on %1RM lifts without altering base 1RM)
  prescribedLoadSnapshot?: number; // Coach's prescribed kg before student load alteration
  studentLoadUpdatedAt?: string; // ISO timestamp when student edited load/reps/sets
  studentLoadSyncedAt?: string; // ISO timestamp when student load edit was confirmed in cloud
  targetLoadGoal?: number; // Meta de Carga (kg) para o dia dentro do monitoramento do exercício
  studentNotes?: string; // Student execution notes (e.g. drop-set, falhou na última série)
  progressionSuggestion?: {
    id?: string;
    category?: ProgressionIdeaCategory;
    text: string;
    suggestedLoadKg?: number;
    suggestedReps?: string;
    suggestedSets?: number;
    date: string;
    coachName?: string;
    seenByStudent?: boolean;
    appliedAt?: string;
    appliedLoadKg?: number;
    appliedReps?: number;
    appliedSets?: number;
  } | null; // Coach progression suggestion sent to athlete
}

export type ProgressionIdeaCategory =
  | 'increase_load'
  | 'increase_reps'
  | 'increase_sets'
  | 'technique_density'
  | 'deload_reduce';

export interface StudentLoadChangeEntry {
  id: string;
  exerciseName: string;
  weekIndex: number;
  tab: string;
  previousLoadKg: number;
  newLoadKg: number;
  prescribedLoadKg?: number;
  reps?: number;
  sets?: number;
  avgRpe?: number | null;
  notes?: string;
  updatedAt: string; // ISO timestamp
  cloudSyncedAt?: string; // ISO timestamp confirmed in cloud
  seenByCoach?: boolean;
}

export type WeekActivityLogAction =
  | 'created'
  | 'published'
  | 'delivered'
  | 'edited'
  | 'received'
  | 'completed';

export interface WeekActivityLogEntry {
  id: string;
  action: WeekActivityLogAction;
  timestamp: string; // ISO timestamp
  actorRole?: 'c' | 'a';
  label: string;
}

export interface WeekPeriod {
  id?: string;
  ph: PhaseType;
  p: number; // base % 1RM
  r: number; // RPE
  tr: string[]; // Workout labels ['A', 'B', 'C']
  ex: ExerciseSetItem[];
  notes?: Record<string, string>; // Coach per-session quick notes {'A': '...', 'B': '...'}
  cy?: string; // Cycle name (e.g. "Ciclo 1")
  ct?: 'b' | 'f' | 'p'; // Cycle objective
  division?: PowerliftingDivision; // Powerlifting division used for this week ('raw_joelheira' | 'raw_faixa' | 'equipado')
  fin?: string | null; // ISO date completed
  pub?: string | null; // ISO date published
  firstPublishedAt?: string | null; // First ISO timestamp when week was marked published
  firstDeliveredAt?: string | null; // First ISO timestamp when week was marked delivered to student
  lastDeliveredAt?: string | null; // Most recent delivery ISO timestamp
  lastEditedAt?: string | null; // Most recent coach edit ISO timestamp
  activityLog?: WeekActivityLogEntry[]; // Structured activity timestamps for coach & student
  completedTabs?: string[]; // Completed workout tabs e.g. ['A', 'B']
  checkpoint?: WeeklyCheckpoint; // End-of-week student check-in with weight and short notes
}

export type WorkoutTrashEntry =
  | {
      id: string;
      kind: 'week';
      deletedAt: string;
      deletedBy: 'c';
      weekIndex: number;
      week: WeekPeriod;
      scheduledWorkouts: Array<{
        date: string;
        workout: { weekIndex: number; workoutLabel: string; notes?: string };
      }>;
    }
  | {
      id: string;
      kind: 'workout';
      deletedAt: string;
      deletedBy: 'c';
      weekId: string;
      weekIndex: number;
      tabIndex: number;
      tabLetter: string;
      exercises: Array<{ index: number; exercise: ExerciseSetItem }>;
      wasCompleted: boolean;
      note?: string;
    };

export interface WeeklyCheckpoint {
  date: string; // YYYY-MM-DD
  bw: number; // Bodyweight in kg
  notes?: string; // Short notes on recovery, sensations, energy, pain
  energyLevel?: number; // Optional 1-5 energy/recovery rating
  completedAt: string; // ISO timestamp
  weekIndex?: number;
}

export interface LogEntry {
  d: string; // YYYY-MM-DD
  l: string; // Lift name (or 'Diário de Bordo' for subjective daily entries)
  k: number; // weight kg (0 for subjective daily entries)
  r: number; // reps (0 for subjective daily entries)
  sets?: number; // sets performed
  kind?: 'lift' | 'diario'; // Entry discriminator
  source?: 'accessory' | 'workout' | 'manual' | 'assessment'; // Origin of log record
  weekIndex?: number; // Optional week index
  tab?: string; // Optional workout tab label (A, B, C...)
  sleepQuality?: number; // 1-5 subjective sleep quality
  stressLevel?: number; // 1-5 subjective stress level
  readiness?: number; // 1-5 subjective pre-workout readiness/disposition
  notes?: string; // Subjective daily observations or exercise notes
  createdAt?: string; // ISO timestamp
}

export interface WorkoutCompletionNotification {
  id: string;
  studentId: string;
  studentName: string;
  weekIndex: number;
  tab: string;
  completedAt: string; // ISO timestamp
  summary?: string;
  readByCoach?: boolean;
}

export type WorkoutDeliveryStatus =
  | 'pending_cloud'
  | 'delivered_cloud'
  | 'received_student'
  | 'seen_student';

export interface WorkoutDeliveryNotice {
  id: string;
  studentId: string;
  studentName: string;
  weekIndices: number[]; // 0-based indices of delivered weeks
  summary: string;
  deliveredAt: string; // ISO timestamp when coach saved & delivered
  cloudConfirmedAt?: string; // ISO timestamp when Firestore write was verified
  studentReceivedAt?: string; // ISO timestamp when student's device synced/received
  studentSeenAt?: string; // ISO timestamp when student opened/acknowledged
  readByStudent?: boolean;
  readByCoach?: boolean;
}

export interface StudentLastWorkoutDelivery {
  id: string;
  deliveredAt: string;
  cloudConfirmedAt?: string;
  studentReceivedAt?: string;
  studentSeenAt?: string;
  weekIndices: number[];
  summary: string;
  status: WorkoutDeliveryStatus;
}

export interface PaymentItem {
  id: string;
  d: string; // YYYY-MM-DD
  v: number; // amount BRL
  m: PaymentMethod;
}

export interface StudentPayment {
  plan: PaymentPlan;
  val: number;
  due: string; // YYYY-MM-DD
  start: string; // YYYY-MM-DD
  hist: PaymentItem[];
}

export interface Competition {
  id: string;
  n: string; // Name
  d: string; // YYYY-MM-DD
  l?: string; // Location
  isMaxTest?: boolean;
}

export interface BodyWeightLog {
  d: string; // YYYY-MM-DD
  bw: number; // weight in kg
  notes?: string; // Optional short notes from weekly check-in or weighing
  weekIndex?: number; // Optional week index associated with check-in
}

export interface HealthLogEntry {
  d: string; // YYYY-MM-DD
  sleep: number; // 1-10 scale (1 = péssimo, 10 = reparador)
  fatigue: number; // 1-10 scale (1 = descansado, 10 = exausto)
  bw?: number; // optional bodyweight in kg recorded on the same day
  notes?: string;
  updatedAt?: string;
}

export type GoalTerm = 'curto' | 'longo'; // Curto Prazo vs Longo Prazo
export type GoalType = '1rm' | 'peso_corporal' | 'volume' | 'consistencia' | 'outro';
export type GoalStatus = 'em_andamento' | 'concluida' | 'expirada';

export interface StudentGoal {
  id: string;
  title: string; // Ex: "Bater recorde de 1RM no supino até o fim do mês"
  term: GoalTerm; // 'curto' | 'longo'
  type: GoalType; // '1rm' | 'peso_corporal' | 'volume' | 'consistencia' | 'outro'
  targetLift?: string; // e.g. "Supino", "Agachamento", "Terra", etc.
  currentVal: number; // e.g. 80 (kg)
  targetVal: number; // e.g. 90 (kg)
  startVal?: number; // e.g. 75 (kg) at goal creation
  unit: string; // "kg", "reps", "treinos", "%", etc.
  deadline: string; // YYYY-MM-DD
  createdAt: string; // YYYY-MM-DD
  status: GoalStatus; // 'em_andamento' | 'concluida' | 'expirada'
  notes?: string; // Coach notes/strategy
  achievedAt?: string; // YYYY-MM-DD when achieved
}

export type BadgeCategory = 'pr' | 'sequencia';
export type BadgeTier = 'bronze' | 'prata' | 'ouro' | 'lendario';

export interface StudentBadgeRecord {
  id: string;
  unlockedAt: string; // YYYY-MM-DD
}

export type ActivityLevel = 'sedentario' | 'leve' | 'moderado' | 'intenso' | 'atleta';
export type MacroObjective = 'cutting' | 'manutencao' | 'bulking';

export interface StudentMacroGoal {
  bw: number; // bodyweight used (kg)
  activityLevel: ActivityLevel;
  objective: MacroObjective;
  calories: number; // suggested daily kcal
  proteinG: number; // grams/day
  carbsG: number; // grams/day
  fatG: number; // grams/day
  fiberG?: number; // grams/day
  coachNote?: string; // Coach nutrition comment / adjustment guidance
  updatedBy?: 'coach' | 'student'; // Who updated the target last
  coachUpdatedAt?: string; // ISO timestamp of coach adjustment
  plannedMealTimes?: MealReminderSlot[]; // Coach-planned meal schedule times
  updatedAt: string; // YYYY-MM-DD
}

export type MealPeriod = 'cafe' | 'almoco' | 'jantar' | 'lanches' | 'extra';

export interface FoodUnitOption {
  label: string; // e.g. 'g', 'ml', 'unidade', 'colher de sopa', 'xícara'
  grams: number; // conversion factor to grams/ml
}

export interface TacoMicronutrients {
  calciumMg?: number;
  ironMg?: number;
  sodiumMg?: number;
  potassiumMg?: number;
  vitaminCMg?: number;
  magnesiumMg?: number;
}

export type DietaryRestrictionTag = 'sem_lactose' | 'sem_gluten' | 'vegetariano';

export interface FoodItem {
  id: string;
  name: string;
  category:
    | 'Proteínas'
    | 'Carboidratos'
    | 'Frutas'
    | 'Vegetais'
    | 'Gorduras'
    | 'Laticínios'
    | 'Suplementos'
    | 'Bebidas';
  tacoCode?: string;
  kcal: number; // per 100g/100ml
  protein: number; // per 100g/100ml
  carbs: number; // per 100g/100ml
  fat: number; // per 100g/100ml
  fiber: number; // per 100g/100ml
  micronutrients?: TacoMicronutrients; // per 100g/100ml
  restrictionTags?: DietaryRestrictionTag[];
  prepVideoUrl?: string;
  prepTip?: string;
  source?: 'TACO' | 'Personalizado';
  units: FoodUnitOption[];
}

export interface MealFoodItem {
  id: string;
  foodId: string;
  foodName: string;
  quantity: number;
  unitLabel: string;
  unitGrams: number;
  gramsEquivalent: number;
  kcal: number; // integer
  protein: number; // 1 decimal
  carbs: number; // 1 decimal
  fat: number; // 1 decimal
  fiber: number; // 1 decimal
  micronutrients?: TacoMicronutrients;
  approvedSubstituteIds?: string[];
}

export interface MealEntry {
  id: string;
  date: string; // YYYY-MM-DD in student local timezone
  period: MealPeriod;
  title: string; // e.g. 'Café da manhã', 'Pré-treino'
  time?: string; // HH:mm
  items: MealFoodItem[];
  createdAt: string;
  updatedAt: string;
}

export type DietDayKey = 'seg' | 'ter' | 'qua' | 'qui' | 'sex' | 'sab' | 'dom';

export type DietPlanScope =
  | 'diario'
  | 'semanal'
  | 'quinzenal'
  | 'mensal'
  | 'personalizado';

export interface DietWeekPlan {
  label?: string;
  weeklyMeals: Partial<Record<DietDayKey, PrescribedMealSlot[]>>;
  dayNotes?: Partial<Record<DietDayKey, string>>;
}

export interface PrescribedMealOption {
  id: string;
  label: string;
  items: MealFoodItem[];
  notes?: string;
}

export type CarbCycleDayType = 'low' | 'high' | 'normal';

export type CarbCyclePattern = '2x1' | '3x1' | 'custom';

export interface CarbCycleDayTarget {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface CarbCycleConfig {
  enabled: boolean;
  pattern: CarbCyclePattern;
  dayTypes: Record<DietDayKey, CarbCycleDayType>;
  lowDayTarget?: CarbCycleDayTarget;
  highDayTarget?: CarbCycleDayTarget;
  normalDayTarget?: CarbCycleDayTarget;
  weekOffset?: number;
  nextWeekNote?: string;
}

export interface DietAuditEntry {
  id: string;
  at: string; // ISO
  actorRole: 'c';
  action: string;
  summary: string;
  versionNumber?: number;
}

export interface DietPlanVersion {
  version: number;
  label: string;
  savedAt: string; // ISO
  published: boolean;
  note?: string;
  snapshot: {
    title?: string;
    scope?: DietPlanScope;
    customScopeLabel?: string;
    cycleWeeks?: number;
    generalNotes?: string;
    meals: PrescribedMealSlot[];
    weeklyMeals?: Partial<Record<DietDayKey, PrescribedMealSlot[]>>;
    dayNotes?: Partial<Record<DietDayKey, string>>;
    carbCycle?: CarbCycleConfig;
  };
}

export interface PrescribedMealSlot {
  id: string;
  period: MealPeriod;
  title: string;
  time: string; // HH:mm
  items: MealFoodItem[];
  options?: PrescribedMealOption[];
  notes?: string;
  substitutions?: string;
  prepVideoUrl?: string;
}

export type PresetMealCategory =
  | 'cafe'
  | 'almoco_jantar'
  | 'lanches_pre'
  | 'ceia_proteico';

export interface PresetMealTemplate {
  id: string;
  title: string;
  category: PresetMealCategory;
  period: MealPeriod;
  defaultTime: string;
  goalTag: string;
  description: string;
  notes?: string;
  substitutions?: string;
  items: MealFoodItem[];
}

export interface StudentDietPlan {
  title?: string;
  scope?: DietPlanScope;
  customScopeLabel?: string;
  startDate?: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD
  cycleWeeks?: number;
  generalNotes?: string;
  meals: PrescribedMealSlot[];
  weeklyMeals?: Partial<Record<DietDayKey, PrescribedMealSlot[]>>;
  dayNotes?: Partial<Record<DietDayKey, string>>;
  multiWeekPlans?: Record<number, DietWeekPlan>;
  carbCycle?: CarbCycleConfig;
  versions?: DietPlanVersion[];
  currentVersion?: number;
  auditLog?: DietAuditEntry[];
  published: boolean;
  publishedAt?: string;
  updatedAt: string;
  updatedBy: 'coach';
}

export type ReadyDietCategory =
  | 'emagrecimento'
  | 'cutting'
  | 'hipertrofia'
  | 'bulking'
  | 'manutencao'
  | 'cetogenica'
  | 'ciclo_carbo';

export interface ReadyDietPlanTemplate {
  id: string;
  title: string;
  category: ReadyDietCategory;
  badge: string;
  objectiveSummary: string;
  description: string;
  scope: DietPlanScope;
  generalNotes: string;
  macroSplitLabel: string;
  baseWeightKg: number;
  baseCalories?: number;
  restrictionTags?: DietaryRestrictionTag[];
  version?: number;
  weeklyMeals: Record<DietDayKey, PrescribedMealSlot[]>;
  dayNotes?: Partial<Record<DietDayKey, string>>;
}

export type DailyNutritionMood = 'no_foco' | 'atencao' | 'saiu_do_plano';

export interface DailyNutritionNote {
  date: string; // YYYY-MM-DD
  note: string;
  adherenceMood?: DailyNutritionMood;
  updatedAt: string;
}

export type HabitCategory = 'sono' | 'hidratacao' | 'nutricao' | 'movimento' | 'recuperacao';

export interface HabitPillar {
  id: string;
  label: string;
  target?: string;
  category: HabitCategory;
  active: boolean;
}

export interface DailyHabitEntry {
  d: string; // YYYY-MM-DD
  completedIds: string[];
  updatedAt?: string;
}

export interface NotificationChannelPrefs {
  push: boolean;
  email: boolean;
}

export interface WaterReminderSlot {
  id: string;
  time: string; // HH:mm in student local time
  amountMl?: number;
  enabled: boolean;
}

export interface StudentHydrationReminderSettings {
  enabled: boolean;
  defaultDoseMl?: number;
  onlyIfBelowTarget?: boolean;
  reminders: WaterReminderSlot[];
  updatedAt?: string;
}

export interface SupplementReminderSlot {
  id: string;
  name: string;
  dosage?: string;
  notes?: string;
  time: string; // HH:mm in student local time
  enabled: boolean;
}

export interface StudentSupplementReminderSettings {
  enabled: boolean;
  reminders: SupplementReminderSlot[];
  updatedAt?: string;
}

export interface StudentWorkoutReminderSettings {
  enabled: boolean;
  time: string; // HH:mm in student local time
  daysOfWeek: number[]; // 0 (Domingo) .. 6 (Sábado)
  onlyIfNotTrainedToday?: boolean;
  customMessage?: string;
  updatedAt?: string;
}

export interface StudentNotificationPreferences {
  emailAddress?: string;
  workout: NotificationChannelPrefs;
  diet?: NotificationChannelPrefs;
  chat: NotificationChannelPrefs;
  financial: NotificationChannelPrefs;
  waterReminders?: StudentHydrationReminderSettings;
  supplementReminders?: StudentSupplementReminderSettings;
  workoutReminder?: StudentWorkoutReminderSettings;
  updatedAt?: string;
}

export interface MealReminderSlot {
  id: string;
  period: MealPeriod;
  label: string;
  time: string; // HH:mm in student local time
  enabled: boolean;
}

export interface StudentMealNotificationSettings {
  enabled: boolean;
  onlyIfUnlogged?: boolean;
  reminders: MealReminderSlot[];
  updatedAt?: string;
}

export type LoadRoundingStep = 1 | 2 | 2.5 | 5 | 10;

export type AnamnesisStatus = 'nao_enviada' | 'agendada' | 'enviada' | 'concluida';

export interface StudentAnamnesisData {
  age?: number;
  heightCm?: number;
  initialWeightKg?: number;
  occupation?: string;
  injuriesOrSurgeries?: string;
  medicalConditions?: string;
  medications?: string;
  medicalClearance?: 'sim' | 'acompanhamento' | 'nao';
  sleepHoursAvg?: number;
  sleepQuality?: 'otimo' | 'bom' | 'regular' | 'ruim';
  stressLevel?: 'baixo' | 'moderado' | 'alto';
  smokingOrAlcohol?: string;
  waterIntakeLiters?: number;
  trainingExperience?: 'iniciante' | 'intermediario' | 'avancado' | 'competidor';
  weeklyAvailabilityDays?: number;
  sessionDurationMinutes?: number;
  primaryObjective?: string;
  foodAllergiesOrRestrictions?: string;
  dietRoutineNotes?: string;
  additionalNotes?: string;
}

export interface StudentAnamnesis {
  token?: string;
  status: AnamnesisStatus;
  scheduledDate?: string; // YYYY-MM-DD
  scheduledTime?: string; // HH:mm
  coachInstructions?: string;
  linkGeneratedAt?: string; // ISO
  sentViaChatAt?: string; // ISO
  submittedAt?: string; // ISO
  reviewedByCoachAt?: string; // ISO timestamp when coach approved/reviewed submitted anamnesis
  updatedAt?: string; // ISO
  data?: StudentAnamnesisData;
}

export interface Student {
  id: string;
  name: string;
  user: string;
  allowDuplicateName?: boolean;
  ph: string; // Password hash
  mustChangePassword?: boolean; // Forces student to set a new personal password after entering with coach-issued temporary password
  tempPasswordUpdatedAt?: string; // ISO timestamp when coach created/reset temporary password
  tempPasswordPreview?: string; // Temporary coach-issued password kept until student sets personal password
  passwordUpdatedAt?: string; // ISO timestamp of last password change
  passwordNote?: string; // Optional coach organization/reminder note for student access
  phone?: string; // Optional WhatsApp/phone number for sending access/password links
  photo: string | null;
  mod: Modality;
  division?: PowerliftingDivision; // Powerlifting equipment division ('raw_joelheira' | 'raw_faixa' | 'equipado')
  tags?: string[]; // Organization & filter tags (e.g. 'Hipertrofia', 'Força', 'Iniciante')
  bw: number; // Bodyweight kg
  bwLogs?: BodyWeightLog[]; // History of bodyweight over time
  healthLogs?: HealthLogEntry[]; // Daily sleep (1-10), fatigue (1-10) & health check-ins
  bwTarget?: number; // Target bodyweight in kg
  bwGoalType?: 'cutting' | 'bulking' | 'manutencao'; // Body weight goal strategy
  waterTargetMl?: number; // Daily water intake target in ml (e.g. 3000)
  waterLogs?: Record<string, number>; // YYYY-MM-DD -> ml consumed today
  blocked?: boolean; // Whether student access is blocked due to overdue payment
  overdueMessage?: string; // Custom warning message displayed on student profile for overdue payment
  email?: string; // Student email for notifications
  notificationPreferences?: StudentNotificationPreferences; // Push and email preferences per category
  mealReminders?: StudentMealNotificationSettings; // Daily scheduled meal reminder push notifications
  rm: Record<string, number>; // 1RM map: { Agachamento: 140, Supino: 90, Terra: 160 }
  rmTargets?: Record<string, number>; // Target 1RM map: { Agachamento: 155, Supino: 100, Terra: 175 }
  rmGoals?: Record<string, { target: number; deadline?: string; notes?: string; updatedAt?: string }>; // Extended RM target metadata
  weeks: WeekPeriod[];
  workoutTrash?: WorkoutTrashEntry[];
  logs: LogEntry[];
  goals?: StudentGoal[]; // Short and long term performance goals
  techniqueNotes?: Record<string, string>; // Fixed technique cues per exercise name (e.g. 'Agachamento': 'Foco em profundidade')
  defaultRestSec?: number; // Custom default rest timer in seconds for this student
  loadRoundingStep?: LoadRoundingStep; // Plate increment rounding step in kg (e.g. 2.5, 5, 10 for commercial gyms)
  activityDates?: string[]; // Deduplicated YYYY-MM-DD dates of workout sessions
  badges?: StudentBadgeRecord[]; // Persisted unlock timestamps for automatic medals
  macroGoal?: StudentMacroGoal; // Saved daily macro targets from macro calculator
  mealLogs?: MealEntry[]; // Daily meal entries with food items & calculated nutrition
  mealNotes?: Record<string, DailyNutritionNote>; // YYYY-MM-DD -> athlete daily nutrition notes
  dietPlan?: StudentDietPlan; // Coach-prescribed meal plan for the athlete to view & follow
  dietPlanSeenAt?: string; // Timestamp when student viewed the latest published diet plan
  favoriteFoodIds?: string[]; // Student favorite food IDs for quick logging
  recentFoodIds?: string[]; // Recently logged food IDs
  nutritionAlertEnabled?: boolean; // Optional coach alert if student has 2+ days without meal logs
  nutritionGoalSeenAt?: string; // Timestamp when student acknowledged coach nutritional target update
  habitPillars?: HabitPillar[]; // Customizable daily consulting pillars outside training
  habitLogs?: DailyHabitEntry[]; // Daily habit adherence records (YYYY-MM-DD -> completed pillar IDs)
  checkInDates?: string[]; // YYYY-MM-DD scheduled check-in dates
  checkInDayOfWeek?: number; // 0 (Sun) to 6 (Sat) for weekly check-in
  scheduledWorkouts?: Record<string, { weekIndex: number; workoutLabel: string; notes?: string }>; // YYYY-MM-DD -> scheduled workout mapping
  ps?: string; // Plan start date YYYY-MM-DD
  comps?: Competition[];
  pay?: StudentPayment;
  seen?: string; // ISO date of last seen updates
  remindedAt?: string; // ISO date when coach sent workout reminder
  lastWorkoutDate?: string; // YYYY-MM-DD date of last recorded workout set
  lastWorkoutTime?: string; // ISO string with precise time (e.g. 2026-11-12T03:30:00Z) of last recorded activity
  workoutNotifications?: WorkoutCompletionNotification[]; // Coach notifications when athlete completes a workout
  workoutDeliveryNotifications?: WorkoutDeliveryNotice[]; // Delivery log & notifications when coach saves/delivers workout
  lastWorkoutDelivery?: StudentLastWorkoutDelivery; // Latest workout delivery state for coach/student tracking
  lastWorkoutEditedAt?: string; // ISO timestamp of last coach prescription edit on workout/weeks
  loadChangeLogs?: StudentLoadChangeEntry[]; // Structured cloud-synced history of student load alterations in workouts
  lastStudentLoadSyncAt?: string; // ISO timestamp of last cloud-confirmed student load save
  accessToken?: string; // Coach-generated direct access token for 1-tap student login links
  anamnesis?: StudentAnamnesis; // Coach-scheduled initial health anamnesis & responses
  athleteNotes?: AthleteNote[]; // Color-coded coach annotations for athletes
  updatedAt?: string; // ISO timestamp of last update to this student document
  rosterSummaryOnly?: boolean; // True when loaded only from slim team_config/main_store manifest before full /students/{id} hydration
}

export type AthleteNoteColor = 'gold' | 'green' | 'blue' | 'amber' | 'red' | 'purple';

export interface AthleteNote {
  id: string;
  title?: string;
  text: string;
  color: AthleteNoteColor;
  pinned?: boolean;
  visibleToStudent?: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface PendingStudent {
  id: string;
  name: string;
  user: string;
  ph: string;
  mod: Modality;
  division?: PowerliftingDivision;
  tags?: string[];
  rm: Record<string, number>;
  photo: string | null;
  createdAt?: string;
}

export interface ExerciseLibraryItem {
  n: string; // Exercise name
  g: MuscleGroup;
  im?: string | null; // Image Data URL
  v?: string | null; // Video URL (YouTube, Vimeo, mp4)
  vf?: string | null; // Video IndexedDB Key
  desc?: string; // Standard technical description (postura, profundidade, trajetória)
  defaultMethod?: TrainingMethodology; // Default methodology when adding this exercise
  defaultMethodDetail?: string; // Default protocol instruction
  methodOptions?: TrainingMethodology[]; // Recommended/enabled methodologies inside this exercise
  mobilityMode?: MobilityPrescriptionMode; // Default mobility format: 'reps' or 'isometria'
  stretchType?: StretchType; // Default stretch type: 'dinamico' or 'estatico'
  rpgChain?: RpgChain; // Default RPG postural chain
  rpgInjuryTarget?: string; // Target injury or pain area (e.g. 'Lombalgia', 'Tendinite Patelar', 'Impingement')
  rpgProtocolNote?: string; // Specific protocol alert for injury treatment during workout execution
  defaultRestSec?: number; // Default rest timer in seconds for this exercise
}

export interface VideoFeedbackResult {
  postura: string;
  profundidade: string;
  trajetoria: string;
  checklist: string[];
  resumoChat: string;
  usedFrame?: boolean;
}

export interface WorkoutTemplate {
  id: string;
  name: string;
  description?: string;
  modality: Modality;
  division?: PowerliftingDivision;
  phase: PhaseType;
  objective?: 'b' | 'f' | 'p';
  weeksCount: number;
  weeks: WeekPeriod[];
  tags?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface TeamStore {
  name: string;
  logo: string | null;
  students: Student[];
  studentIds?: string[]; // Authoritative list of registered student IDs for reliable cross-device Firestore lookup
  pending: PendingStudent[];
  lib: ExerciseLibraryItem[];
  removedLibNames?: string[];
  templates?: WorkoutTemplate[];
  removedTemplateIds?: string[];
  customFoods?: FoodItem[];
  favoriteDietTemplateIds?: string[];
  customDietTemplates?: ReadyDietPlanTemplate[];
  allowSelfRegistration?: boolean;
  pubm?: number;
}

export interface UserSession {
  r: 'c' | 'a'; // 'c' = coach/treinador, 'a' = aluno
  id?: string; // student ID if r === 'a'
}

export interface SavedStudentAccount {
  id: string;
  name: string;
  user: string;
  ph: string; // Password hash snapshot so quick-login invalidates if coach changes password
  photo: string | null;
  mod: string;
  savedAt: string;
}

export type ChatMediaType = 'video' | 'image' | 'audio' | 'link';

export interface ChatMessage {
  id: string;
  studentId: string;
  senderRole: 'c' | 'a'; // 'c' = coach, 'a' = aluno
  senderName: string;
  text: string;
  mediaType?: ChatMediaType | null;
  mediaUrl?: string | null;
  mediaName?: string | null;
  exerciseRef?: string | null; // Optional exercise/workout context tag (e.g. "Agachamento · Sem 2")
  createdAt: string; // ISO timestamp
  readByCoach?: boolean;
  readByStudent?: boolean;
  pendingSync?: boolean;
}

export interface SyncLogEntry {
  id: string;
  timestamp: string;
  type: 'success' | 'error' | 'info' | 'warn';
  source: string;
  message: string;
  details?: string;
}


