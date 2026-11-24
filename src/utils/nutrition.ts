import {
  DietDayKey,
  DietPlanScope,
  DietWeekPlan,
  DietaryRestrictionTag,
  FoodItem,
  MealEntry,
  MealFoodItem,
  MealPeriod,
  MealReminderSlot,
  PrescribedMealOption,
  PrescribedMealSlot,
  PresetMealCategory,
  PresetMealTemplate,
  ReadyDietCategory,
  ReadyDietPlanTemplate,
  Student,
  StudentDietPlan,
  StudentHydrationReminderSettings,
  StudentMealNotificationSettings,
  StudentSupplementReminderSettings,
  SupplementReminderSlot,
  WaterReminderSlot,
} from '../types';
import { TACO_597_FOODS } from '../data/tacoFoods';
import { uid } from './calc';

export const MEAL_PERIOD_ORDER: MealPeriod[] = ['cafe', 'almoco', 'jantar', 'lanches'];

export const MEAL_PERIOD_META: Record<
  MealPeriod,
  { label: string; shortLabel: string; defaultTime: string; color: string }
> = {
  cafe: {
    label: 'Café da Manhã',
    shortLabel: 'Café',
    defaultTime: '07:30',
    color: '#d9ac3c',
  },
  almoco: {
    label: 'Almoço',
    shortLabel: 'Almoço',
    defaultTime: '12:30',
    color: '#34d399',
  },
  jantar: {
    label: 'Jantar',
    shortLabel: 'Jantar',
    defaultTime: '20:00',
    color: '#6fa8bf',
  },
  lanches: {
    label: 'Lanches',
    shortLabel: 'Lanches',
    defaultTime: '16:00',
    color: '#e67e22',
  },
  extra: {
    label: 'Refeição Extra',
    shortLabel: 'Extra',
    defaultTime: '22:00',
    color: '#c084fc',
  },
};

// Base TACO completa (597+ alimentos com macros, micronutrientes e medidas caseiras)
const LEGACY_FOOD_ITEMS: FoodItem[] = [
  // Proteínas
  {
    id: 'frango_peito_grelhado',
    name: 'Peito de Frango Grelhado',
    category: 'Proteínas',
    kcal: 159,
    protein: 32.0,
    carbs: 0.0,
    fat: 2.5,
    fiber: 0.0,
    units: [
      { label: 'g', grams: 1 },
      { label: 'filé médio (120g)', grams: 120 },
      { label: 'colher de sopa picado (20g)', grams: 20 },
    ],
  },
  {
    id: 'patinho_moido_cozido',
    name: 'Carne Moída (Patinho Cozido)',
    category: 'Proteínas',
    kcal: 219,
    protein: 35.9,
    carbs: 0.0,
    fat: 7.3,
    fiber: 0.0,
    units: [
      { label: 'g', grams: 1 },
      { label: 'colher de sopa (25g)', grams: 25 },
      { label: 'concha média (100g)', grams: 100 },
    ],
  },
  {
    id: 'alcatra_grelhada',
    name: 'Alcatra / Contra-filé Grelhado',
    category: 'Proteínas',
    kcal: 241,
    protein: 31.9,
    carbs: 0.0,
    fat: 11.6,
    fiber: 0.0,
    units: [
      { label: 'g', grams: 1 },
      { label: 'bife médio (120g)', grams: 120 },
    ],
  },
  {
    id: 'ovo_inteiro_cozido',
    name: 'Ovo de Galinha Inteiro (Cozido/Mexido)',
    category: 'Proteínas',
    kcal: 146,
    protein: 13.3,
    carbs: 0.6,
    fat: 9.5,
    fiber: 0.0,
    units: [
      { label: 'unidade (50g)', grams: 50 },
      { label: 'g', grams: 1 },
    ],
  },
  {
    id: 'clara_ovo',
    name: 'Clara de Ovo Cozida/Pasteurizada',
    category: 'Proteínas',
    kcal: 52,
    protein: 10.9,
    carbs: 0.7,
    fat: 0.2,
    fiber: 0.0,
    units: [
      { label: 'unidade (33g)', grams: 33 },
      { label: 'g', grams: 1 },
      { label: 'ml', grams: 1 },
    ],
  },
  {
    id: 'tilapia_grelhada',
    name: 'Filé de Tilápia Grelhado',
    category: 'Proteínas',
    kcal: 128,
    protein: 26.2,
    carbs: 0.0,
    fat: 2.7,
    fiber: 0.0,
    units: [
      { label: 'g', grams: 1 },
      { label: 'filé médio (120g)', grams: 120 },
    ],
  },
  {
    id: 'salmao_grelhado',
    name: 'Salmão Grelhado',
    category: 'Proteínas',
    kcal: 243,
    protein: 26.1,
    carbs: 0.0,
    fat: 14.5,
    fiber: 0.0,
    units: [
      { label: 'g', grams: 1 },
      { label: 'posta média (130g)', grams: 130 },
    ],
  },
  {
    id: 'atum_agua',
    name: 'Atum Sólido em Água (Escorrido)',
    category: 'Proteínas',
    kcal: 116,
    protein: 25.5,
    carbs: 0.0,
    fat: 0.8,
    fiber: 0.0,
    units: [
      { label: 'g', grams: 1 },
      { label: 'lata escorrida (120g)', grams: 120 },
      { label: 'colher de sopa (20g)', grams: 20 },
    ],
  },
  {
    id: 'lombo_suino',
    name: 'Lombo Suíno Assado',
    category: 'Proteínas',
    kcal: 210,
    protein: 35.7,
    carbs: 0.0,
    fat: 6.4,
    fiber: 0.0,
    units: [
      { label: 'g', grams: 1 },
      { label: 'fatia média (90g)', grams: 90 },
    ],
  },
  {
    id: 'tofu_firme',
    name: 'Tofu Firme',
    category: 'Proteínas',
    kcal: 76,
    protein: 8.1,
    carbs: 1.9,
    fat: 4.8,
    fiber: 0.3,
    units: [
      { label: 'g', grams: 1 },
      { label: 'fatia média (40g)', grams: 40 },
    ],
  },
  // Proteínas adicionais Tabela TACO
  {
    id: 'coxa_frango_sem_pele',
    name: 'Sobrecoxa / Coxa de Frango Assada s/ Pele',
    category: 'Proteínas',
    source: 'TACO',
    kcal: 215,
    protein: 28.5,
    carbs: 0.0,
    fat: 10.4,
    fiber: 0.0,
    units: [
      { label: 'g', grams: 1 },
      { label: 'unidade média (90g)', grams: 90 },
    ],
  },
  {
    id: 'file_mignon_grelhado',
    name: 'Filé Mignon Grelhado',
    category: 'Proteínas',
    source: 'TACO',
    kcal: 220,
    protein: 32.8,
    carbs: 0.0,
    fat: 8.8,
    fiber: 0.0,
    units: [
      { label: 'g', grams: 1 },
      { label: 'bife médio (120g)', grams: 120 },
    ],
  },
  {
    id: 'acem_cozido',
    name: 'Acém Bovino Cozido / Moído',
    category: 'Proteínas',
    source: 'TACO',
    kcal: 212,
    protein: 26.7,
    carbs: 0.0,
    fat: 10.9,
    fiber: 0.0,
    units: [
      { label: 'g', grams: 1 },
      { label: 'colher de sopa (25g)', grams: 25 },
      { label: 'porção (120g)', grams: 120 },
    ],
  },
  {
    id: 'lagarto_cozido',
    name: 'Lagarto Bovino Cozido',
    category: 'Proteínas',
    source: 'TACO',
    kcal: 222,
    protein: 32.9,
    carbs: 0.0,
    fat: 9.1,
    fiber: 0.0,
    units: [
      { label: 'g', grams: 1 },
      { label: 'fatia média (80g)', grams: 80 },
    ],
  },
  {
    id: 'bisteca_suina_grelhada',
    name: 'Bisteca Suína Grelhada',
    category: 'Proteínas',
    source: 'TACO',
    kcal: 280,
    protein: 28.9,
    carbs: 0.0,
    fat: 17.5,
    fiber: 0.0,
    units: [
      { label: 'g', grams: 1 },
      { label: 'unidade média (110g)', grams: 110 },
    ],
  },
  {
    id: 'bacon_frito_taco',
    name: 'Bacon / Toucinho Grelhado',
    category: 'Proteínas',
    source: 'TACO',
    kcal: 558,
    protein: 27.3,
    carbs: 0.0,
    fat: 48.7,
    fiber: 0.0,
    units: [
      { label: 'g', grams: 1 },
      { label: 'fatia média (15g)', grams: 15 },
    ],
  },
  {
    id: 'sardinha_conserva_oleo',
    name: 'Sardinha em Conserva (Escorrida)',
    category: 'Proteínas',
    source: 'TACO',
    kcal: 285,
    protein: 15.9,
    carbs: 0.0,
    fat: 24.0,
    fiber: 0.0,
    units: [
      { label: 'g', grams: 1 },
      { label: 'lata escorrida (84g)', grams: 84 },
    ],
  },
  {
    id: 'merluza_cozida',
    name: 'Pescada / Merluza Cozida',
    category: 'Proteínas',
    source: 'TACO',
    kcal: 122,
    protein: 26.6,
    carbs: 0.0,
    fat: 0.9,
    fiber: 0.0,
    units: [
      { label: 'g', grams: 1 },
      { label: 'filé médio (120g)', grams: 120 },
    ],
  },
  {
    id: 'peito_peru_defumado',
    name: 'Peito de Peru Defumado',
    category: 'Proteínas',
    source: 'TACO',
    kcal: 104,
    protein: 21.0,
    carbs: 1.2,
    fat: 1.5,
    fiber: 0.0,
    units: [
      { label: 'g', grams: 1 },
      { label: 'fatia (20g)', grams: 20 },
    ],
  },
  {
    id: 'camarao_cozido',
    name: 'Camarão Cozido s/ Casca',
    category: 'Proteínas',
    source: 'TACO',
    kcal: 90,
    protein: 19.0,
    carbs: 0.0,
    fat: 1.0,
    fiber: 0.0,
    units: [
      { label: 'g', grams: 1 },
      { label: 'porção (100g)', grams: 100 },
    ],
  },

  // Carboidratos & Grãos
  {
    id: 'arroz_branco_cozido',
    name: 'Arroz Branco Cozido',
    category: 'Carboidratos',
    kcal: 128,
    protein: 2.5,
    carbs: 28.1,
    fat: 0.2,
    fiber: 1.6,
    units: [
      { label: 'g', grams: 1 },
      { label: 'colher de sopa (25g)', grams: 25 },
      { label: 'escumadeira média (80g)', grams: 80 },
      { label: 'xícara (160g)', grams: 160 },
    ],
  },
  {
    id: 'arroz_integral_cozido',
    name: 'Arroz Integral Cozido',
    category: 'Carboidratos',
    kcal: 124,
    protein: 2.6,
    carbs: 25.8,
    fat: 1.0,
    fiber: 2.7,
    units: [
      { label: 'g', grams: 1 },
      { label: 'colher de sopa (25g)', grams: 25 },
      { label: 'xícara (160g)', grams: 160 },
    ],
  },
  {
    id: 'feijao_carioca_cozido',
    name: 'Feijão Carioca Cozido (com caldo)',
    category: 'Carboidratos',
    kcal: 76,
    protein: 4.8,
    carbs: 13.6,
    fat: 0.5,
    fiber: 8.5,
    units: [
      { label: 'g', grams: 1 },
      { label: 'concha média (86g)', grams: 86 },
      { label: 'colher de sopa (20g)', grams: 20 },
    ],
  },
  {
    id: 'feijao_preto_cozido',
    name: 'Feijão Preto Cozido',
    category: 'Carboidratos',
    kcal: 77,
    protein: 4.5,
    carbs: 14.0,
    fat: 0.5,
    fiber: 8.4,
    units: [
      { label: 'g', grams: 1 },
      { label: 'concha média (86g)', grams: 86 },
      { label: 'colher de sopa (20g)', grams: 20 },
    ],
  },
  {
    id: 'batata_doce_cozida',
    name: 'Batata-Doce Cozida',
    category: 'Carboidratos',
    kcal: 77,
    protein: 0.6,
    carbs: 18.4,
    fat: 0.1,
    fiber: 2.2,
    units: [
      { label: 'g', grams: 1 },
      { label: 'unidade média (140g)', grams: 140 },
      { label: 'colher de sopa (30g)', grams: 30 },
    ],
  },
  {
    id: 'batata_inglesa_cozida',
    name: 'Batata Inglesa Cozida',
    category: 'Carboidratos',
    kcal: 52,
    protein: 1.2,
    carbs: 11.9,
    fat: 0.1,
    fiber: 1.3,
    units: [
      { label: 'g', grams: 1 },
      { label: 'unidade média (130g)', grams: 130 },
    ],
  },
  {
    id: 'mandioca_cozida',
    name: 'Mandioca / Aipim Cozido',
    category: 'Carboidratos',
    kcal: 125,
    protein: 0.6,
    carbs: 30.1,
    fat: 0.3,
    fiber: 1.6,
    units: [
      { label: 'g', grams: 1 },
      { label: 'pedaço médio (80g)', grams: 80 },
    ],
  },
  {
    id: 'macarrao_cozido',
    name: 'Macarrão Comum Cozido',
    category: 'Carboidratos',
    kcal: 131,
    protein: 4.5,
    carbs: 26.5,
    fat: 0.5,
    fiber: 1.5,
    units: [
      { label: 'g', grams: 1 },
      { label: 'pegador (100g)', grams: 100 },
      { label: 'xícara (140g)', grams: 140 },
    ],
  },
  {
    id: 'aveia_flocos',
    name: 'Aveia em Flocos',
    category: 'Carboidratos',
    kcal: 394,
    protein: 13.9,
    carbs: 66.6,
    fat: 8.5,
    fiber: 9.1,
    units: [
      { label: 'g', grams: 1 },
      { label: 'colher de sopa (15g)', grams: 15 },
      { label: 'xícara (80g)', grams: 80 },
    ],
  },
  {
    id: 'pao_frances',
    name: 'Pão Francês',
    category: 'Carboidratos',
    kcal: 300,
    protein: 8.0,
    carbs: 58.6,
    fat: 3.1,
    fiber: 2.3,
    units: [
      { label: 'unidade (50g)', grams: 50 },
      { label: 'g', grams: 1 },
    ],
  },
  {
    id: 'pao_forma_integral',
    name: 'Pão de Forma Integral',
    category: 'Carboidratos',
    kcal: 253,
    protein: 9.4,
    carbs: 49.9,
    fat: 3.7,
    fiber: 6.9,
    units: [
      { label: 'fatia (25g)', grams: 25 },
      { label: 'g', grams: 1 },
    ],
  },
  {
    id: 'pao_forma_tradicional',
    name: 'Pão de Forma Tradicional',
    category: 'Carboidratos',
    kcal: 269,
    protein: 8.3,
    carbs: 50.2,
    fat: 3.5,
    fiber: 2.5,
    units: [
      { label: 'fatia (25g)', grams: 25 },
      { label: 'g', grams: 1 },
    ],
  },
  {
    id: 'tapioca_goma',
    name: 'Goma de Tapioca Hidratada',
    category: 'Carboidratos',
    kcal: 240,
    protein: 0.0,
    carbs: 60.0,
    fat: 0.0,
    fiber: 0.0,
    units: [
      { label: 'g', grams: 1 },
      { label: 'colher de sopa (20g)', grams: 20 },
    ],
  },
  {
    id: 'cuscuz_milho',
    name: 'Cuscuz de Milho Cozido',
    category: 'Carboidratos',
    kcal: 113,
    protein: 2.2,
    carbs: 25.3,
    fat: 0.7,
    fiber: 2.1,
    units: [
      { label: 'g', grams: 1 },
      { label: 'fatia média (100g)', grams: 100 },
      { label: 'colher de sopa (25g)', grams: 25 },
    ],
  },
  {
    id: 'granola_tradicional',
    name: 'Granola Tradicional',
    category: 'Carboidratos',
    kcal: 421,
    protein: 9.2,
    carbs: 71.0,
    fat: 11.4,
    fiber: 6.8,
    units: [
      { label: 'g', grams: 1 },
      { label: 'colher de sopa (15g)', grams: 15 },
      { label: 'xícara (80g)', grams: 80 },
    ],
  },
  {
    id: 'mel_abelha',
    name: 'Mel de Abelha',
    category: 'Carboidratos',
    kcal: 309,
    protein: 0.3,
    carbs: 84.0,
    fat: 0.0,
    fiber: 0.0,
    units: [
      { label: 'g', grams: 1 },
      { label: 'colher de sopa (20g)', grams: 20 },
      { label: 'colher de chá (7g)', grams: 7 },
    ],
  },
  // Carboidratos & Leguminosas adicionais Tabela TACO
  {
    id: 'arroz_parboilizado_cozido',
    name: 'Arroz Parboilizado Cozido',
    category: 'Carboidratos',
    source: 'TACO',
    kcal: 123,
    protein: 2.5,
    carbs: 26.2,
    fat: 0.3,
    fiber: 1.6,
    units: [
      { label: 'g', grams: 1 },
      { label: 'colher de sopa (25g)', grams: 25 },
      { label: 'escumadeira média (80g)', grams: 80 },
    ],
  },
  {
    id: 'inhame_cozido',
    name: 'Inhame / Cará Cozido',
    category: 'Carboidratos',
    source: 'TACO',
    kcal: 97,
    protein: 2.1,
    carbs: 23.2,
    fat: 0.2,
    fiber: 1.7,
    units: [
      { label: 'g', grams: 1 },
      { label: 'pedaço médio (80g)', grams: 80 },
    ],
  },
  {
    id: 'abobora_cabotia_cozida',
    name: 'Abóbora Cabotiá Cozida',
    category: 'Carboidratos',
    source: 'TACO',
    kcal: 48,
    protein: 1.4,
    carbs: 10.8,
    fat: 0.7,
    fiber: 2.5,
    units: [
      { label: 'g', grams: 1 },
      { label: 'colher de sopa (30g)', grams: 30 },
      { label: 'porção (150g)', grams: 150 },
    ],
  },
  {
    id: 'lentilha_cozida',
    name: 'Lentilha Cozida',
    category: 'Carboidratos',
    source: 'TACO',
    kcal: 93,
    protein: 6.3,
    carbs: 16.3,
    fat: 0.5,
    fiber: 7.9,
    units: [
      { label: 'g', grams: 1 },
      { label: 'concha média (90g)', grams: 90 },
      { label: 'colher de sopa (20g)', grams: 20 },
    ],
  },
  {
    id: 'grao_de_bico_cozido',
    name: 'Grão-de-Bico Cozido',
    category: 'Carboidratos',
    source: 'TACO',
    kcal: 164,
    protein: 8.9,
    carbs: 27.4,
    fat: 2.6,
    fiber: 7.6,
    units: [
      { label: 'g', grams: 1 },
      { label: 'colher de sopa (22g)', grams: 22 },
      { label: 'concha média (90g)', grams: 90 },
    ],
  },
  {
    id: 'farinha_aveia',
    name: 'Farinha / Farelo de Aveia',
    category: 'Carboidratos',
    source: 'TACO',
    kcal: 388,
    protein: 14.3,
    carbs: 67.0,
    fat: 7.4,
    fiber: 9.1,
    units: [
      { label: 'g', grams: 1 },
      { label: 'colher de sopa (15g)', grams: 15 },
    ],
  },
  {
    id: 'milho_verde_cozido',
    name: 'Milho Verde Cozido',
    category: 'Carboidratos',
    source: 'TACO',
    kcal: 98,
    protein: 3.3,
    carbs: 21.0,
    fat: 0.6,
    fiber: 3.9,
    units: [
      { label: 'g', grams: 1 },
      { label: 'colher de sopa (24g)', grams: 24 },
      { label: 'espiga média (100g)', grams: 100 },
    ],
  },
  {
    id: 'pao_sirio',
    name: 'Pão Sírio / Pita Médio',
    category: 'Carboidratos',
    source: 'TACO',
    kcal: 275,
    protein: 9.1,
    carbs: 55.1,
    fat: 1.2,
    fiber: 2.4,
    units: [
      { label: 'unidade média (50g)', grams: 50 },
      { label: 'g', grams: 1 },
    ],
  },

  // Frutas
  {
    id: 'banana_prata',
    name: 'Banana Prata',
    category: 'Frutas',
    kcal: 98,
    protein: 1.3,
    carbs: 26.0,
    fat: 0.1,
    fiber: 2.0,
    units: [
      { label: 'unidade média (70g)', grams: 70 },
      { label: 'g', grams: 1 },
    ],
  },
  {
    id: 'banana_nanica',
    name: 'Banana Nanica',
    category: 'Frutas',
    kcal: 92,
    protein: 1.4,
    carbs: 23.8,
    fat: 0.1,
    fiber: 1.9,
    units: [
      { label: 'unidade média (90g)', grams: 90 },
      { label: 'g', grams: 1 },
    ],
  },
  {
    id: 'maca_fuji',
    name: 'Maçã Fuji (com casca)',
    category: 'Frutas',
    kcal: 56,
    protein: 0.3,
    carbs: 15.2,
    fat: 0.0,
    fiber: 1.3,
    units: [
      { label: 'unidade média (130g)', grams: 130 },
      { label: 'g', grams: 1 },
    ],
  },
  {
    id: 'mamao_papaya',
    name: 'Mamão Papaya',
    category: 'Frutas',
    kcal: 40,
    protein: 0.5,
    carbs: 10.4,
    fat: 0.1,
    fiber: 1.0,
    units: [
      { label: 'g', grams: 1 },
      { label: 'metade (150g)', grams: 150 },
      { label: 'fatia média (100g)', grams: 100 },
    ],
  },
  {
    id: 'morango',
    name: 'Morango Fresco',
    category: 'Frutas',
    kcal: 30,
    protein: 0.9,
    carbs: 6.8,
    fat: 0.3,
    fiber: 1.7,
    units: [
      { label: 'g', grams: 1 },
      { label: 'xícara (150g)', grams: 150 },
      { label: 'unidade (12g)', grams: 12 },
    ],
  },
  {
    id: 'abacate',
    name: 'Abacate',
    category: 'Frutas',
    kcal: 96,
    protein: 1.2,
    carbs: 6.0,
    fat: 8.4,
    fiber: 6.3,
    units: [
      { label: 'g', grams: 1 },
      { label: 'colher de sopa (25g)', grams: 25 },
      { label: 'metade média (120g)', grams: 120 },
    ],
  },
  {
    id: 'laranja_pera',
    name: 'Laranja Pera',
    category: 'Frutas',
    kcal: 37,
    protein: 1.0,
    carbs: 8.9,
    fat: 0.1,
    fiber: 0.8,
    units: [
      { label: 'unidade média (140g)', grams: 140 },
      { label: 'g', grams: 1 },
    ],
  },
  {
    id: 'uva_thompson',
    name: 'Uva sem Semente',
    category: 'Frutas',
    kcal: 69,
    protein: 0.7,
    carbs: 18.1,
    fat: 0.2,
    fiber: 0.9,
    units: [
      { label: 'g', grams: 1 },
      { label: 'xícara (150g)', grams: 150 },
    ],
  },
  {
    id: 'abacaxi',
    name: 'Abacaxi Pérola',
    category: 'Frutas',
    kcal: 48,
    protein: 0.9,
    carbs: 12.3,
    fat: 0.1,
    fiber: 1.0,
    units: [
      { label: 'fatia média (75g)', grams: 75 },
      { label: 'g', grams: 1 },
    ],
  },
  // Frutas adicionais Tabela TACO
  {
    id: 'melancia',
    name: 'Melancia Fresca',
    category: 'Frutas',
    source: 'TACO',
    kcal: 33,
    protein: 0.9,
    carbs: 8.1,
    fat: 0.0,
    fiber: 0.1,
    units: [
      { label: 'g', grams: 1 },
      { label: 'fatia média (200g)', grams: 200 },
    ],
  },
  {
    id: 'melao',
    name: 'Melão Amarelo / Cantaloupe',
    category: 'Frutas',
    source: 'TACO',
    kcal: 29,
    protein: 0.7,
    carbs: 7.5,
    fat: 0.0,
    fiber: 0.3,
    units: [
      { label: 'g', grams: 1 },
      { label: 'fatia grande (150g)', grams: 150 },
    ],
  },
  {
    id: 'manga_palmer',
    name: 'Manga Palmer / Tommy',
    category: 'Frutas',
    source: 'TACO',
    kcal: 51,
    protein: 0.9,
    carbs: 12.8,
    fat: 0.2,
    fiber: 1.6,
    units: [
      { label: 'g', grams: 1 },
      { label: 'unidade média (180g)', grams: 180 },
    ],
  },
  {
    id: 'goiaba_vermelha',
    name: 'Goiaba Vermelha com Casca',
    category: 'Frutas',
    source: 'TACO',
    kcal: 54,
    protein: 1.1,
    carbs: 13.0,
    fat: 0.4,
    fiber: 6.2,
    units: [
      { label: 'unidade média (120g)', grams: 120 },
      { label: 'g', grams: 1 },
    ],
  },
  {
    id: 'kiwi',
    name: 'Kiwi Fresco',
    category: 'Frutas',
    source: 'TACO',
    kcal: 51,
    protein: 1.3,
    carbs: 11.5,
    fat: 0.6,
    fiber: 2.7,
    units: [
      { label: 'unidade (75g)', grams: 75 },
      { label: 'g', grams: 1 },
    ],
  },
  {
    id: 'pera_williams',
    name: 'Pera Williams',
    category: 'Frutas',
    source: 'TACO',
    kcal: 53,
    protein: 0.6,
    carbs: 14.0,
    fat: 0.1,
    fiber: 3.0,
    units: [
      { label: 'unidade média (130g)', grams: 130 },
      { label: 'g', grams: 1 },
    ],
  },
  {
    id: 'acai_polpa_pura',
    name: 'Polpa de Açaí Pura (sem açúcar)',
    category: 'Frutas',
    source: 'TACO',
    kcal: 58,
    protein: 0.8,
    carbs: 6.2,
    fat: 3.9,
    fiber: 2.6,
    units: [
      { label: 'g', grams: 1 },
      { label: 'sachê (100g)', grams: 100 },
    ],
  },

  // Vegetais & Legumes
  {
    id: 'brocolis_cozido',
    name: 'Brócolis Cozido',
    category: 'Vegetais',
    kcal: 25,
    protein: 2.1,
    carbs: 4.4,
    fat: 0.5,
    fiber: 3.4,
    units: [
      { label: 'g', grams: 1 },
      { label: 'xícara (90g)', grams: 90 },
      { label: 'colher de sopa (20g)', grams: 20 },
    ],
  },
  {
    id: 'alface_americana',
    name: 'Alface / Folhas Verdes',
    category: 'Vegetais',
    kcal: 11,
    protein: 1.3,
    carbs: 1.7,
    fat: 0.2,
    fiber: 1.8,
    units: [
      { label: 'g', grams: 1 },
      { label: 'prato de sobremesa (50g)', grams: 50 },
      { label: 'folha (10g)', grams: 10 },
    ],
  },
  {
    id: 'tomate_cru',
    name: 'Tomate Salada',
    category: 'Vegetais',
    kcal: 15,
    protein: 1.1,
    carbs: 3.1,
    fat: 0.2,
    fiber: 1.2,
    units: [
      { label: 'unidade média (100g)', grams: 100 },
      { label: 'fatia (15g)', grams: 15 },
      { label: 'g', grams: 1 },
    ],
  },
  {
    id: 'cenoura_cozida',
    name: 'Cenoura Cozida/Crua',
    category: 'Vegetais',
    kcal: 30,
    protein: 0.8,
    carbs: 6.7,
    fat: 0.2,
    fiber: 2.6,
    units: [
      { label: 'g', grams: 1 },
      { label: 'colher de sopa ralada (15g)', grams: 15 },
      { label: 'unidade média (100g)', grams: 100 },
    ],
  },
  {
    id: 'abobrinha_cozida',
    name: 'Abobrinha Refogada/Cozida',
    category: 'Vegetais',
    kcal: 15,
    protein: 1.1,
    carbs: 3.0,
    fat: 0.2,
    fiber: 1.6,
    units: [
      { label: 'g', grams: 1 },
      { label: 'colher de sopa (25g)', grams: 25 },
    ],
  },
  {
    id: 'couve_flor_cozida',
    name: 'Couve-Flor Cozida',
    category: 'Vegetais',
    kcal: 19,
    protein: 1.2,
    carbs: 3.9,
    fat: 0.3,
    fiber: 2.1,
    units: [
      { label: 'g', grams: 1 },
      { label: 'xícara (100g)', grams: 100 },
    ],
  },
  // Vegetais adicionais Tabela TACO
  {
    id: 'espinafre_refogado',
    name: 'Espinafre Refogado / Cozido',
    category: 'Vegetais',
    source: 'TACO',
    kcal: 23,
    protein: 2.7,
    carbs: 3.4,
    fat: 0.3,
    fiber: 2.5,
    units: [
      { label: 'g', grams: 1 },
      { label: 'colher de sopa (25g)', grams: 25 },
      { label: 'xícara (100g)', grams: 100 },
    ],
  },
  {
    id: 'couve_manteiga_refogada',
    name: 'Couve-Manteiga Refogada',
    category: 'Vegetais',
    source: 'TACO',
    kcal: 90,
    protein: 1.7,
    carbs: 8.7,
    fat: 6.6,
    fiber: 5.7,
    units: [
      { label: 'g', grams: 1 },
      { label: 'colher de sopa (25g)', grams: 25 },
    ],
  },
  {
    id: 'chuchu_cozido',
    name: 'Chuchu Cozido',
    category: 'Vegetais',
    source: 'TACO',
    kcal: 19,
    protein: 0.4,
    carbs: 4.8,
    fat: 0.0,
    fiber: 1.0,
    units: [
      { label: 'g', grams: 1 },
      { label: 'colher de sopa (30g)', grams: 30 },
    ],
  },
  {
    id: 'pepino_cru',
    name: 'Pepino Cru c/ Casca',
    category: 'Vegetais',
    source: 'TACO',
    kcal: 10,
    protein: 0.9,
    carbs: 2.0,
    fat: 0.0,
    fiber: 1.1,
    units: [
      { label: 'g', grams: 1 },
      { label: 'fatia (10g)', grams: 10 },
      { label: 'xícara (100g)', grams: 100 },
    ],
  },
  {
    id: 'berinjela_cozida',
    name: 'Berinjela Cozida / Grelhada',
    category: 'Vegetais',
    source: 'TACO',
    kcal: 19,
    protein: 0.7,
    carbs: 4.5,
    fat: 0.1,
    fiber: 2.5,
    units: [
      { label: 'g', grams: 1 },
      { label: 'colher de sopa (25g)', grams: 25 },
    ],
  },
  {
    id: 'vagem_cozida',
    name: 'Vagem Cozida',
    category: 'Vegetais',
    source: 'TACO',
    kcal: 25,
    protein: 1.8,
    carbs: 5.3,
    fat: 0.2,
    fiber: 2.4,
    units: [
      { label: 'g', grams: 1 },
      { label: 'colher de sopa (25g)', grams: 25 },
    ],
  },
  {
    id: 'beterraba_cozida',
    name: 'Beterraba Cozida',
    category: 'Vegetais',
    source: 'TACO',
    kcal: 32,
    protein: 1.3,
    carbs: 7.2,
    fat: 0.1,
    fiber: 1.9,
    units: [
      { label: 'g', grams: 1 },
      { label: 'fatia (15g)', grams: 15 },
    ],
  },

  // Gorduras & Oleaginosas
  {
    id: 'azeite_oliva',
    name: 'Azeite de Oliva Extra Virgem',
    category: 'Gorduras',
    kcal: 884,
    protein: 0.0,
    carbs: 0.0,
    fat: 100.0,
    fiber: 0.0,
    units: [
      { label: 'ml', grams: 0.92 },
      { label: 'colher de sopa (13g)', grams: 13 },
      { label: 'colher de chá (4g)', grams: 4 },
      { label: 'g', grams: 1 },
    ],
  },
  {
    id: 'pasta_amendoim',
    name: 'Pasta de Amendoim Integral',
    category: 'Gorduras',
    kcal: 588,
    protein: 25.0,
    carbs: 20.0,
    fat: 50.0,
    fiber: 6.0,
    units: [
      { label: 'g', grams: 1 },
      { label: 'colher de sopa (15g)', grams: 15 },
      { label: 'colher de chá (5g)', grams: 5 },
    ],
  },
  {
    id: 'castanha_para',
    name: 'Castanha-do-Pará / Caju',
    category: 'Gorduras',
    kcal: 643,
    protein: 14.5,
    carbs: 15.1,
    fat: 63.5,
    fiber: 7.9,
    units: [
      { label: 'unidade (4g)', grams: 4 },
      { label: 'g', grams: 1 },
    ],
  },
  {
    id: 'manteiga_com_sal',
    name: 'Manteiga Tradicional',
    category: 'Gorduras',
    kcal: 726,
    protein: 0.4,
    carbs: 0.1,
    fat: 82.4,
    fiber: 0.0,
    units: [
      { label: 'g', grams: 1 },
      { label: 'colher de chá (5g)', grams: 5 },
      { label: 'ponta de faca (10g)', grams: 10 },
    ],
  },
  // Gorduras & Oleaginosas adicionais Tabela TACO (inclui Cetogênica)
  {
    id: 'oleo_coco',
    name: 'Óleo de Coco Extra Virgem',
    category: 'Gorduras',
    source: 'TACO',
    kcal: 862,
    protein: 0.0,
    carbs: 0.0,
    fat: 99.0,
    fiber: 0.0,
    units: [
      { label: 'g', grams: 1 },
      { label: 'colher de sopa (13g)', grams: 13 },
      { label: 'colher de chá (5g)', grams: 5 },
    ],
  },
  {
    id: 'amendoim_torrado',
    name: 'Amendoim Torrado sem Sal',
    category: 'Gorduras',
    source: 'TACO',
    kcal: 606,
    protein: 22.5,
    carbs: 18.7,
    fat: 54.0,
    fiber: 7.8,
    units: [
      { label: 'g', grams: 1 },
      { label: 'colher de sopa (17g)', grams: 17 },
    ],
  },
  {
    id: 'nozes_cruas',
    name: 'Nozes / Amêndoas',
    category: 'Gorduras',
    source: 'TACO',
    kcal: 620,
    protein: 14.0,
    carbs: 18.4,
    fat: 59.4,
    fiber: 7.2,
    units: [
      { label: 'g', grams: 1 },
      { label: 'unidade (5g)', grams: 5 },
    ],
  },
  {
    id: 'semente_chia',
    name: 'Semente de Chia',
    category: 'Gorduras',
    source: 'TACO',
    kcal: 486,
    protein: 16.5,
    carbs: 42.1,
    fat: 30.7,
    fiber: 34.4,
    units: [
      { label: 'g', grams: 1 },
      { label: 'colher de sopa (12g)', grams: 12 },
    ],
  },
  {
    id: 'linhaca_dourada',
    name: 'Semente de Linhaça Dourada',
    category: 'Gorduras',
    source: 'TACO',
    kcal: 495,
    protein: 14.1,
    carbs: 43.3,
    fat: 32.3,
    fiber: 33.5,
    units: [
      { label: 'g', grams: 1 },
      { label: 'colher de sopa (12g)', grams: 12 },
    ],
  },
  {
    id: 'creme_de_leite',
    name: 'Creme de Leite Tradicional',
    category: 'Gorduras',
    source: 'TACO',
    kcal: 221,
    protein: 1.5,
    carbs: 4.5,
    fat: 22.5,
    fiber: 0.0,
    units: [
      { label: 'g', grams: 1 },
      { label: 'colher de sopa (15g)', grams: 15 },
    ],
  },

  // Laticínios
  {
    id: 'leite_desnatado',
    name: 'Leite Desnatado',
    category: 'Laticínios',
    kcal: 35,
    protein: 3.4,
    carbs: 5.0,
    fat: 0.2,
    fiber: 0.0,
    units: [
      { label: 'ml', grams: 1 },
      { label: 'copo (200ml)', grams: 200 },
      { label: 'xícara (240ml)', grams: 240 },
    ],
  },
  {
    id: 'leite_integral',
    name: 'Leite Integral',
    category: 'Laticínios',
    kcal: 61,
    protein: 3.2,
    carbs: 4.7,
    fat: 3.3,
    fiber: 0.0,
    units: [
      { label: 'ml', grams: 1 },
      { label: 'copo (200ml)', grams: 200 },
      { label: 'xícara (240ml)', grams: 240 },
    ],
  },
  {
    id: 'iogurte_natural_desnatado',
    name: 'Iogurte Natural Desnatado',
    category: 'Laticínios',
    kcal: 41,
    protein: 4.1,
    carbs: 5.8,
    fat: 0.2,
    fiber: 0.0,
    units: [
      { label: 'g', grams: 1 },
      { label: 'pote (170g)', grams: 170 },
    ],
  },
  {
    id: 'queijo_minas_frescal',
    name: 'Queijo Minas Frescal',
    category: 'Laticínios',
    kcal: 264,
    protein: 17.4,
    carbs: 3.2,
    fat: 20.2,
    fiber: 0.0,
    units: [
      { label: 'g', grams: 1 },
      { label: 'fatia média (30g)', grams: 30 },
    ],
  },
  {
    id: 'queijo_mussarela',
    name: 'Queijo Mussarela',
    category: 'Laticínios',
    kcal: 330,
    protein: 22.6,
    carbs: 3.0,
    fat: 25.2,
    fiber: 0.0,
    units: [
      { label: 'fatia (20g)', grams: 20 },
      { label: 'g', grams: 1 },
    ],
  },
  {
    id: 'requeijao_light',
    name: 'Requeijão Cremoso Light',
    category: 'Laticínios',
    kcal: 185,
    protein: 10.5,
    carbs: 3.8,
    fat: 14.0,
    fiber: 0.0,
    units: [
      { label: 'g', grams: 1 },
      { label: 'colher de sopa (30g)', grams: 30 },
    ],
  },
  {
    id: 'cottage',
    name: 'Queijo Cottage',
    category: 'Laticínios',
    kcal: 98,
    protein: 11.1,
    carbs: 3.4,
    fat: 4.3,
    fiber: 0.0,
    units: [
      { label: 'g', grams: 1 },
      { label: 'colher de sopa (30g)', grams: 30 },
    ],
  },
  // Laticínios adicionais Tabela TACO
  {
    id: 'queijo_coalho',
    name: 'Queijo Coalho',
    category: 'Laticínios',
    source: 'TACO',
    kcal: 347,
    protein: 24.1,
    carbs: 2.0,
    fat: 27.1,
    fiber: 0.0,
    units: [
      { label: 'g', grams: 1 },
      { label: 'espeto / fatia (45g)', grams: 45 },
    ],
  },
  {
    id: 'queijo_parmesao',
    name: 'Queijo Parmesão',
    category: 'Laticínios',
    source: 'TACO',
    kcal: 453,
    protein: 35.6,
    carbs: 1.7,
    fat: 33.5,
    fiber: 0.0,
    units: [
      { label: 'g', grams: 1 },
      { label: 'colher de sopa ralado (10g)', grams: 10 },
    ],
  },
  {
    id: 'ricota_fresca',
    name: 'Queijo Ricota Fresca',
    category: 'Laticínios',
    source: 'TACO',
    kcal: 140,
    protein: 12.6,
    carbs: 3.8,
    fat: 8.1,
    fiber: 0.0,
    units: [
      { label: 'g', grams: 1 },
      { label: 'fatia média (35g)', grams: 35 },
    ],
  },
  {
    id: 'iogurte_grego_natural',
    name: 'Iogurte Grego Natural Integral',
    category: 'Laticínios',
    source: 'TACO',
    kcal: 97,
    protein: 9.0,
    carbs: 3.6,
    fat: 5.0,
    fiber: 0.0,
    units: [
      { label: 'g', grams: 1 },
      { label: 'pote (100g)', grams: 100 },
    ],
  },

  // Suplementos & Bebidas
  {
    id: 'whey_protein_concentrado',
    name: 'Whey Protein Concentrado',
    category: 'Suplementos',
    kcal: 400,
    protein: 80.0,
    carbs: 8.0,
    fat: 5.0,
    fiber: 0.0,
    units: [
      { label: 'scoop (30g)', grams: 30 },
      { label: 'g', grams: 1 },
    ],
  },
  {
    id: 'whey_protein_isolado',
    name: 'Whey Protein Isolado',
    category: 'Suplementos',
    kcal: 373,
    protein: 90.0,
    carbs: 1.5,
    fat: 0.8,
    fiber: 0.0,
    units: [
      { label: 'scoop (30g)', grams: 30 },
      { label: 'g', grams: 1 },
    ],
  },
  {
    id: 'creatina_monohidratada',
    name: 'Creatina Monohidratada',
    category: 'Suplementos',
    kcal: 0,
    protein: 0.0,
    carbs: 0.0,
    fat: 0.0,
    fiber: 0.0,
    units: [
      { label: 'scoop / dosador (5g)', grams: 5 },
      { label: 'g', grams: 1 },
    ],
  },
  {
    id: 'albumina_po',
    name: 'Albumina em Pó',
    category: 'Suplementos',
    kcal: 360,
    protein: 80.0,
    carbs: 5.0,
    fat: 0.5,
    fiber: 0.0,
    units: [
      { label: 'colher de sopa (14g)', grams: 14 },
      { label: 'scoop (30g)', grams: 30 },
      { label: 'g', grams: 1 },
    ],
  },
  {
    id: 'hipercalorico',
    name: 'Hipercalórico Padrão',
    category: 'Suplementos',
    kcal: 380,
    protein: 15.0,
    carbs: 75.0,
    fat: 2.0,
    fiber: 1.5,
    units: [
      { label: 'dosador (40g)', grams: 40 },
      { label: 'g', grams: 1 },
    ],
  },
  {
    id: 'cafe_preto_sem_acucar',
    name: 'Café Coado sem Açúcar',
    category: 'Bebidas',
    kcal: 2,
    protein: 0.2,
    carbs: 0.0,
    fat: 0.0,
    fiber: 0.0,
    units: [
      { label: 'ml', grams: 1 },
      { label: 'xícara pequena (50ml)', grams: 50 },
      { label: 'caneca (200ml)', grams: 200 },
    ],
  },
  {
    id: 'suco_laranja_natural',
    name: 'Suco de Laranja Natural',
    category: 'Bebidas',
    kcal: 45,
    protein: 0.7,
    carbs: 10.4,
    fat: 0.2,
    fiber: 0.2,
    units: [
      { label: 'ml', grams: 1 },
      { label: 'copo (250ml)', grams: 250 },
    ],
  },
  {
    id: 'agua_de_coco',
    name: 'Água de Coco',
    category: 'Bebidas',
    kcal: 22,
    protein: 0.0,
    carbs: 5.3,
    fat: 0.0,
    fiber: 0.1,
    units: [
      { label: 'ml', grams: 1 },
      { label: 'caixinha (200ml)', grams: 200 },
    ],
  },
  {
    id: 'mct_oil',
    name: 'Óleo TCM (MCT C8/C10)',
    category: 'Suplementos',
    kcal: 830,
    protein: 0.0,
    carbs: 0.0,
    fat: 93.0,
    fiber: 0.0,
    units: [
      { label: 'ml', grams: 1 },
      { label: 'colher de sopa (15ml)', grams: 15 },
      { label: 'g', grams: 1 },
    ],
  },
  {
    id: 'maltodextrina',
    name: 'Maltodextrina / Palatinose',
    category: 'Suplementos',
    kcal: 380,
    protein: 0.0,
    carbs: 95.0,
    fat: 0.0,
    fiber: 0.0,
    units: [
      { label: 'g', grams: 1 },
      { label: 'dosador (30g)', grams: 30 },
    ],
  },
  {
    id: 'cha_verde_sem_acucar',
    name: 'Chá Verde / Chá Mate sem Açúcar',
    category: 'Bebidas',
    source: 'TACO',
    kcal: 2,
    protein: 0.0,
    carbs: 0.3,
    fat: 0.0,
    fiber: 0.0,
    units: [
      { label: 'ml', grams: 1 },
      { label: 'xícara (200ml)', grams: 200 },
    ],
  },
];

const normalizeFoodText = (val: string): string =>
  val
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

const inferLegacyRestrictionTags = (item: FoodItem): DietaryRestrictionTag[] => {
  const n = normalizeFoodText(item.name);
  const tags: DietaryRestrictionTag[] = [];
  const hasDairy =
    item.category === 'Laticínios' ||
    n.includes('whey') ||
    n.includes('leite') ||
    n.includes('queijo') ||
    n.includes('requeijao') ||
    n.includes('cottage') ||
    n.includes('iogurte') ||
    n.includes('manteiga') ||
    n.includes('creme de leite') ||
    n.includes('hipercalorico');
  const hasGluten =
    n.includes('pao') ||
    n.includes('macarrao') ||
    n.includes('granola') ||
    n.includes('aveia');
  const hasMeat =
    n.includes('frango') ||
    n.includes('carne') ||
    n.includes('patinho') ||
    n.includes('alcatra') ||
    n.includes('contra-file') ||
    n.includes('mignon') ||
    n.includes('acem') ||
    n.includes('lagarto') ||
    n.includes('bisteca') ||
    n.includes('bacon') ||
    n.includes('lombo') ||
    n.includes('tilapia') ||
    n.includes('salmao') ||
    n.includes('atum') ||
    n.includes('sardinha') ||
    n.includes('merluza') ||
    n.includes('pescada') ||
    n.includes('camarao') ||
    n.includes('peru');

  if (!hasDairy) tags.push('sem_lactose');
  if (!hasGluten) tags.push('sem_gluten');
  if (!hasMeat) tags.push('vegetariano');
  return tags;
};

const TACO_BY_NORM_NAME = new Map<string, FoodItem>(
  TACO_597_FOODS.map((f) => [normalizeFoodText(f.name), f])
);

const ENRICHED_LEGACY_ITEMS: FoodItem[] = LEGACY_FOOD_ITEMS.map((legacy) => {
  const norm = normalizeFoodText(legacy.name);
  const matchedTaco = TACO_BY_NORM_NAME.get(norm);
  return {
    ...legacy,
    source: legacy.source || 'TACO',
    tacoCode: matchedTaco?.tacoCode,
    micronutrients: matchedTaco?.micronutrients || {
      calciumMg: legacy.category === 'Laticínios' ? 140 : legacy.category === 'Vegetais' ? 45 : 18,
      ironMg: legacy.category === 'Proteínas' ? 1.4 : legacy.category === 'Carboidratos' ? 1.1 : 0.5,
      sodiumMg: legacy.category === 'Laticínios' ? 280 : 45,
      potassiumMg: legacy.category === 'Frutas' || legacy.category === 'Vegetais' ? 240 : 190,
      vitaminCMg: legacy.category === 'Frutas' || legacy.category === 'Vegetais' ? 22 : 0,
      magnesiumMg: legacy.category === 'Gorduras' ? 85 : 24,
    },
    restrictionTags: matchedTaco?.restrictionTags || inferLegacyRestrictionTags(legacy),
    prepTip: matchedTaco?.prepTip,
  };
});

const USED_FOOD_KEYS = new Set<string>(ENRICHED_LEGACY_ITEMS.map((f) => normalizeFoodText(f.name)));
const USED_FOOD_IDS = new Set<string>(ENRICHED_LEGACY_ITEMS.map((f) => f.id));

export const FOOD_DATABASE: FoodItem[] = [
  ...ENRICHED_LEGACY_ITEMS,
  ...TACO_597_FOODS.filter((f) => {
    const k = normalizeFoodText(f.name);
    if (USED_FOOD_IDS.has(f.id) || USED_FOOD_KEYS.has(k)) return false;
    USED_FOOD_IDS.add(f.id);
    USED_FOOD_KEYS.add(k);
    return true;
  }),
];

export const round1 = (val: number): number => Math.round(val * 10) / 10;

/**
 * Retorna a data YYYY-MM-DD respeitando o fuso horário local do aluno.
 */
export const getLocalDateISO = (date: Date = new Date()): string => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

export const shiftLocalDateISO = (dateISO: string, deltaDays: number): string => {
  const [y, m, d] = dateISO.split('-').map(Number);
  const dt = new Date(y || 2026, (m || 1) - 1, (d || 1) + deltaDays, 12, 0, 0);
  return getLocalDateISO(dt);
};

/**
 * Calcula valores nutricionais pela fórmula: (quantidade_em_g / 100) * valor_por_100g.
 * Arredonda kcal para inteiro e macros/fibras para 1 casa decimal.
 */
export const calculateFoodNutrition = (
  food: FoodItem,
  quantity: number,
  unitGrams: number,
  unitLabel: string,
  existingItemId?: string
): MealFoodItem | null => {
  if (!Number.isFinite(quantity) || quantity <= 0) return null;
  if (!Number.isFinite(unitGrams) || unitGrams <= 0) return null;

  const gramsEquivalent = round1(quantity * unitGrams);
  const factor = gramsEquivalent / 100;
  const micro = food.micronutrients;

  return {
    id: existingItemId || uid(),
    foodId: food.id,
    foodName: food.name,
    quantity: round1(quantity),
    unitLabel,
    unitGrams,
    gramsEquivalent,
    kcal: Math.round(food.kcal * factor),
    protein: round1(food.protein * factor),
    carbs: round1(food.carbs * factor),
    fat: round1(food.fat * factor),
    fiber: round1(food.fiber * factor),
    micronutrients: micro
      ? {
          calciumMg: micro.calciumMg !== undefined ? Math.round(micro.calciumMg * factor) : undefined,
          ironMg: micro.ironMg !== undefined ? round1(micro.ironMg * factor) : undefined,
          sodiumMg: micro.sodiumMg !== undefined ? Math.round(micro.sodiumMg * factor) : undefined,
          potassiumMg: micro.potassiumMg !== undefined ? Math.round(micro.potassiumMg * factor) : undefined,
          vitaminCMg: micro.vitaminCMg !== undefined ? round1(micro.vitaminCMg * factor) : undefined,
          magnesiumMg: micro.magnesiumMg !== undefined ? Math.round(micro.magnesiumMg * factor) : undefined,
        }
      : undefined,
  };
};

export const findFoodById = (foodId: string, extraCatalog?: FoodItem[]): FoodItem | undefined => {
  const fromExtra = extraCatalog?.find((f) => f.id === foodId);
  if (fromExtra) return fromExtra;
  return FOOD_DATABASE.find((f) => f.id === foodId);
};

export const searchFoodsLocal = (
  query: string,
  category: string = 'all',
  page: number = 1,
  limit: number = 30,
  restrictions?: DietaryRestrictionTag[],
  extraCatalog?: FoodItem[]
): { items: FoodItem[]; total: number; page: number; totalPages: number } => {
  const normalized = normalizeFoodText(query);
  const catalog = extraCatalog && extraCatalog.length > 0 ? extraCatalog : FOOD_DATABASE;

  const filtered = catalog.filter((f) => {
    if (category !== 'all' && f.category !== category) return false;
    if (restrictions && restrictions.length > 0) {
      const tags = new Set(f.restrictionTags || []);
      if (!restrictions.every((r) => tags.has(r))) return false;
    }
    if (!normalized) return true;
    const target = normalizeFoodText(`${f.name} ${f.tacoCode || ''} ${f.category}`);
    return target.includes(normalized);
  });

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * limit;
  return {
    items: filtered.slice(start, start + limit),
    total,
    page: safePage,
    totalPages,
  };
};

export interface NutritionTotals {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  itemsCount: number;
}

export const sumMealItems = (items: MealFoodItem[]): NutritionTotals => {
  let kcal = 0;
  let protein = 0;
  let carbs = 0;
  let fat = 0;
  let fiber = 0;
  items.forEach((it) => {
    kcal += Number(it.kcal) || 0;
    protein += Number(it.protein) || 0;
    carbs += Number(it.carbs) || 0;
    fat += Number(it.fat) || 0;
    fiber += Number(it.fiber) || 0;
  });
  return {
    kcal: Math.round(kcal),
    protein: round1(protein),
    carbs: round1(carbs),
    fat: round1(fat),
    fiber: round1(fiber),
    itemsCount: items.length,
  };
};

export const summarizeDayMeals = (mealLogs: MealEntry[] | undefined, dateISO: string) => {
  const dayMeals = (mealLogs || []).filter((m) => m.date === dateISO);
  const allItems = dayMeals.flatMap((m) => m.items || []);
  const totals = sumMealItems(allItems);

  return {
    date: dateISO,
    meals: dayMeals,
    totals,
  };
};

export interface DailyHistorySummary {
  date: string;
  totals: NutritionTotals;
  mealsCount: number;
  goalCalories: number | null;
  adherenceStatus: 'met' | 'over' | 'under' | 'empty' | 'no_goal';
}

export const summarizeNutritionRange = (student: Student, days: number = 7) => {
  const today = getLocalDateISO();
  const goalKcal = student.macroGoal?.calories && student.macroGoal.calories > 0 ? student.macroGoal.calories : null;
  const dailyList: DailyHistorySummary[] = [];

  for (let i = 0; i < days; i++) {
    const d = shiftLocalDateISO(today, -i);
    const daySummary = summarizeDayMeals(student.mealLogs, d);
    const hasLogs = daySummary.totals.itemsCount > 0;
    let adherenceStatus: DailyHistorySummary['adherenceStatus'] = 'empty';
    if (hasLogs) {
      if (!goalKcal) {
        adherenceStatus = 'no_goal';
      } else {
        const ratio = daySummary.totals.kcal / goalKcal;
        if (ratio >= 0.85 && ratio <= 1.15) adherenceStatus = 'met';
        else if (ratio > 1.15) adherenceStatus = 'over';
        else adherenceStatus = 'under';
      }
    }

    dailyList.push({
      date: d,
      totals: daySummary.totals,
      mealsCount: daySummary.meals.filter((m) => (m.items || []).length > 0).length,
      goalCalories: goalKcal,
      adherenceStatus,
    });
  }

  const loggedDays = dailyList.filter((d) => d.totals.itemsCount > 0);
  const metDays = dailyList.filter((d) => d.adherenceStatus === 'met').length;

  const avgKcal =
    loggedDays.length > 0
      ? Math.round(loggedDays.reduce((acc, d) => acc + d.totals.kcal, 0) / loggedDays.length)
      : 0;
  const avgProtein =
    loggedDays.length > 0
      ? round1(loggedDays.reduce((acc, d) => acc + d.totals.protein, 0) / loggedDays.length)
      : 0;
  const avgCarbs =
    loggedDays.length > 0
      ? round1(loggedDays.reduce((acc, d) => acc + d.totals.carbs, 0) / loggedDays.length)
      : 0;
  const avgFat =
    loggedDays.length > 0
      ? round1(loggedDays.reduce((acc, d) => acc + d.totals.fat, 0) / loggedDays.length)
      : 0;
  const avgFiber =
    loggedDays.length > 0
      ? round1(loggedDays.reduce((acc, d) => acc + d.totals.fiber, 0) / loggedDays.length)
      : 0;

  // Days since last logged meal
  const allLoggedDates = Array.from(
    new Set(
      (student.mealLogs || [])
        .filter((m) => (m.items || []).length > 0)
        .map((m) => m.date)
    )
  ).sort();

  const lastLogDate = allLoggedDates.length > 0 ? allLoggedDates[allLoggedDates.length - 1] : null;
  let daysWithoutLogs = 999;
  if (lastLogDate) {
    const [ly, lm, ld] = lastLogDate.split('-').map(Number);
    const [ty, tm, td] = today.split('-').map(Number);
    const lastMs = new Date(ly, (lm || 1) - 1, ld || 1, 12, 0, 0).getTime();
    const todayMs = new Date(ty, (tm || 1) - 1, td || 1, 12, 0, 0).getTime();
    daysWithoutLogs = Math.max(0, Math.round((todayMs - lastMs) / 864e5));
  }

  return {
    dailyList,
    loggedDaysCount: loggedDays.length,
    metDaysCount: metDays,
    totalDays: days,
    adherencePct: goalKcal ? Math.round((metDays / days) * 100) : Math.round((loggedDays.length / days) * 100),
    averages: {
      kcal: avgKcal,
      protein: avgProtein,
      carbs: avgCarbs,
      fat: avgFat,
      fiber: avgFiber,
    },
    lastLogDate,
    daysWithoutLogs,
  };
};

export const suggestDefaultFiberGoal = (calories: number): number => {
  if (!Number.isFinite(calories) || calories <= 0) return 28;
  return Math.min(45, Math.max(22, Math.round((calories / 1000) * 14)));
};

export const createDefaultMealReminders = (): MealReminderSlot[] =>
  MEAL_PERIOD_ORDER.map((period) => ({
    id: `meal_${period}`,
    period,
    label: MEAL_PERIOD_META[period].label,
    time: MEAL_PERIOD_META[period].defaultTime,
    enabled: true,
  })).sort((a, b) => a.time.localeCompare(b.time));

export const isValidHHmm = (value: string): boolean => /^([01]\d|2[0-3]):[0-5]\d$/.test(value.trim());

export const getCoachPlannedMealTimes = (
  student: Student
): MealReminderSlot[] => {
  const coachTimes = student.macroGoal?.plannedMealTimes;
  const source =
    coachTimes && coachTimes.length > 0
      ? coachTimes
      : createDefaultMealReminders();

  return source
    .map((slot) => ({
      id: slot.id || `meal_${slot.period || uid()}`,
      period: slot.period || 'lanches',
      label: (slot.label || MEAL_PERIOD_META[slot.period || 'lanches'].label).trim(),
      time: isValidHHmm(slot.time || '')
        ? slot.time.trim()
        : MEAL_PERIOD_META[slot.period || 'lanches'].defaultTime,
      enabled: slot.enabled !== false,
    }))
    .sort((a, b) => a.time.localeCompare(b.time));
};

export const getStudentMealNotificationSettings = (
  student: Student
): StudentMealNotificationSettings => {
  const saved = student.mealReminders;
  const rawList =
    saved?.reminders && saved.reminders.length > 0
      ? saved.reminders
      : getCoachPlannedMealTimes(student);

  const reminders = rawList
    .map((slot) => ({
      id: slot.id || uid(),
      period: slot.period || 'lanches',
      label: (slot.label || MEAL_PERIOD_META[slot.period || 'lanches'].label).trim(),
      time: isValidHHmm(slot.time || '') ? slot.time.trim() : MEAL_PERIOD_META[slot.period || 'lanches'].defaultTime,
      enabled: slot.enabled !== false,
    }))
    .sort((a, b) => a.time.localeCompare(b.time));

  return {
    enabled: Boolean(saved?.enabled),
    onlyIfUnlogged: saved?.onlyIfUnlogged !== false,
    reminders,
    updatedAt: saved?.updatedAt,
  };
};

export const isMealSlotLoggedOnDate = (
  mealLogs: MealEntry[] | undefined,
  dateISO: string,
  slot: MealReminderSlot
): boolean => {
  const dayMeals = (mealLogs || []).filter(
    (m) => m.date === dateISO && (m.items || []).length > 0
  );
  if (dayMeals.length === 0) return false;

  if (slot.period !== 'extra') {
    return dayMeals.some((m) => m.period === slot.period);
  }

  const normalizedSlotLabel = slot.label.trim().toLowerCase();
  return dayMeals.some(
    (m) =>
      m.period === 'extra' &&
      (m.title.trim().toLowerCase() === normalizedSlotLabel || m.time === slot.time)
  );
};

export const buildMealReminderNotificationPayload = (
  student: Student,
  slot: MealReminderSlot,
  dateISO: string = getLocalDateISO()
): { title: string; body: string; tag: string } => {
  const todayTotals = summarizeDayMeals(student.mealLogs, dateISO).totals;
  const goal = student.macroGoal;

  const title = `Hora de registrar: ${slot.label}`;
  let body: string;

  if (goal && goal.calories > 0) {
    const remainingKcal = Math.max(0, Math.round(goal.calories - todayTotals.kcal));
    const planOrigin = goal.updatedBy === 'coach' ? 'plano do treinador' : 'sua meta diária';
    const basePart =
      todayTotals.kcal > 0
        ? `Registre sua refeição (${slot.time}) seguindo o ${planOrigin}: restam ${remainingKcal} kcal de ${goal.calories} kcal (${goal.proteinG}g P).`
        : `Registre sua refeição (${slot.time}) conforme o ${planOrigin}: meta de ${goal.calories} kcal · ${goal.proteinG}g P · ${goal.carbsG}g C · ${goal.fatG}g G.`;
    body = goal.coachNote ? `${basePart} Orientação: ${goal.coachNote}` : basePart;
  } else {
    body = `Lembrete diário (${slot.time}): abra Minhas Refeições para registrar os alimentos consumidos.`;
  }

  return {
    title,
    body,
    tag: `meal-reminder-${student.id}-${dateISO}-${slot.id}`,
  };
};

export const sendBrowserPushNotification = async (
  title: string,
  body: string,
  tag?: string
): Promise<boolean> => {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return false;
  }
  if (Notification.permission !== 'granted') {
    return false;
  }

  try {
    if ('serviceWorker' in navigator) {
      const registration = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 1200)),
      ]);
      if (registration && typeof registration.showNotification === 'function') {
        await registration.showNotification(title, {
          body,
          tag,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
        });
        return true;
      }
    }
  } catch {
    // Fallback to window Notification constructor below
  }

  try {
    new Notification(title, { body, tag });
    return true;
  } catch {
    return false;
  }
};

export const FOOD_CATEGORY_LIST = [
  'all',
  'Proteínas',
  'Carboidratos',
  'Frutas',
  'Vegetais',
  'Gorduras',
  'Laticínios',
  'Suplementos',
  'Bebidas',
] as const;

export const createDefaultPrescribedMeals = (): PrescribedMealSlot[] => [
  {
    id: `diet_${uid()}`,
    period: 'cafe',
    title: MEAL_PERIOD_META.cafe.label,
    time: MEAL_PERIOD_META.cafe.defaultTime,
    items: [],
  },
  {
    id: `diet_${uid()}`,
    period: 'almoco',
    title: MEAL_PERIOD_META.almoco.label,
    time: MEAL_PERIOD_META.almoco.defaultTime,
    items: [],
  },
  {
    id: `diet_${uid()}`,
    period: 'lanches',
    title: MEAL_PERIOD_META.lanches.label,
    time: MEAL_PERIOD_META.lanches.defaultTime,
    items: [],
  },
  {
    id: `diet_${uid()}`,
    period: 'jantar',
    title: MEAL_PERIOD_META.jantar.label,
    time: MEAL_PERIOD_META.jantar.defaultTime,
    items: [],
  },
];

export const summarizeDietPlan = (dietPlan?: StudentDietPlan | null) => {
  const meals = dietPlan?.meals || [];
  const allItems = meals.flatMap((m) => m.items || []);
  const totals = sumMealItems(allItems);
  const activeMealsCount = meals.filter((m) => (m.items || []).length > 0).length;
  return {
    totals,
    mealsCount: meals.length,
    activeMealsCount,
  };
};

export const cloneMealFoodItems = (items: MealFoodItem[]): MealFoodItem[] =>
  items.map((item) => ({
    ...item,
    id: uid(),
  }));

export const buildPlannedMealTimesFromDietPlan = (
  meals: PrescribedMealSlot[]
): MealReminderSlot[] =>
  meals
    .map((slot) => ({
      id: slot.id || `meal_${uid()}`,
      period: slot.period || 'extra',
      label: (slot.title || MEAL_PERIOD_META[slot.period || 'extra'].label).trim(),
      time: isValidHHmm(slot.time || '')
        ? slot.time.trim()
        : MEAL_PERIOD_META[slot.period || 'extra'].defaultTime,
      enabled: true,
    }))
    .sort((a, b) => a.time.localeCompare(b.time));

export const findMatchingLoggedMealForSlot = (
  mealLogs: MealEntry[] | undefined,
  dateISO: string,
  slot: PrescribedMealSlot
): MealEntry | undefined => {
  const dayMeals = (mealLogs || []).filter((m) => m.date === dateISO);
  if (dayMeals.length === 0) return undefined;

  if (slot.period !== 'extra') {
    return dayMeals.find((m) => m.period === slot.period);
  }

  const normalizedTitle = (slot.title || '').trim().toLowerCase();
  return dayMeals.find(
    (m) =>
      m.period === 'extra' &&
      ((m.title || '').trim().toLowerCase() === normalizedTitle ||
        (Boolean(slot.time) && m.time === slot.time))
  );
};

export const isPrescribedSlotLoggedOnDate = (
  mealLogs: MealEntry[] | undefined,
  dateISO: string,
  slot: PrescribedMealSlot
): boolean => {
  const match = findMatchingLoggedMealForSlot(mealLogs, dateISO, slot);
  if (!match || (match.items || []).length === 0) return false;

  const allPrescribedItems = [
    ...(slot.items || []),
    ...(slot.options || []).flatMap((opt) => opt.items || []),
  ];
  if (allPrescribedItems.length === 0) return true;

  // Considers slot followed when at least one food from main menu or any alternative option is logged
  const loggedFoodIds = new Set(match.items.map((it) => it.foodId));
  return allPrescribedItems.some((si) => loggedFoodIds.has(si.foodId));
};

export const DIET_DAY_ORDER: DietDayKey[] = ['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'];

export const DIET_DAY_META: Record<
  DietDayKey,
  { label: string; shortLabel: string; jsDay: number }
> = {
  seg: { label: 'Segunda-feira', shortLabel: 'Seg', jsDay: 1 },
  ter: { label: 'Terça-feira', shortLabel: 'Ter', jsDay: 2 },
  qua: { label: 'Quarta-feira', shortLabel: 'Qua', jsDay: 3 },
  qui: { label: 'Quinta-feira', shortLabel: 'Qui', jsDay: 4 },
  sex: { label: 'Sexta-feira', shortLabel: 'Sex', jsDay: 5 },
  sab: { label: 'Sábado', shortLabel: 'Sáb', jsDay: 6 },
  dom: { label: 'Domingo', shortLabel: 'Dom', jsDay: 0 },
};

const JS_DAY_TO_DIET_KEY: Record<number, DietDayKey> = {
  0: 'dom',
  1: 'seg',
  2: 'ter',
  3: 'qua',
  4: 'qui',
  5: 'sex',
  6: 'sab',
};

export const getDietDayKeyFromDateISO = (dateISO: string): DietDayKey => {
  const [y, m, d] = dateISO.split('-').map(Number);
  const dt = new Date(y || 2026, (m || 1) - 1, d || 1, 12, 0, 0);
  return JS_DAY_TO_DIET_KEY[dt.getDay()] || 'seg';
};

export const getDateISOForDietDayInWeek = (
  referenceDateISO: string,
  targetDayKey: DietDayKey
): string => {
  const currentKey = getDietDayKeyFromDateISO(referenceDateISO);
  const currentIdx = DIET_DAY_ORDER.indexOf(currentKey);
  const targetIdx = DIET_DAY_ORDER.indexOf(targetDayKey);
  return shiftLocalDateISO(referenceDateISO, targetIdx - currentIdx);
};

export const clonePrescribedMealOptions = (
  options?: PrescribedMealOption[]
): PrescribedMealOption[] | undefined => {
  if (!options || options.length === 0) return undefined;
  return options.map((opt) => ({
    ...opt,
    id: `opt_${uid()}`,
    items: cloneMealFoodItems(opt.items || []),
  }));
};

export const clonePrescribedMeals = (meals: PrescribedMealSlot[]): PrescribedMealSlot[] =>
  meals.map((m) => ({
    ...m,
    id: `diet_${uid()}`,
    items: cloneMealFoodItems(m.items || []),
    options: clonePrescribedMealOptions(m.options),
  }));

export const getDietMealsForDay = (
  dietPlan: StudentDietPlan | undefined | null,
  dayKey: DietDayKey,
  weekIndex = 0
): PrescribedMealSlot[] => {
  if (!dietPlan) return [];
  const weekEntry = dietPlan.multiWeekPlans?.[weekIndex];
  if (weekEntry?.weeklyMeals && Array.isArray(weekEntry.weeklyMeals[dayKey])) {
    return weekEntry.weeklyMeals[dayKey] || [];
  }
  const weekly = dietPlan.weeklyMeals;
  if (weekly && Array.isArray(weekly[dayKey])) {
    return weekly[dayKey] || [];
  }
  return dietPlan.meals || [];
};

export const getDietDayNote = (
  dietPlan: StudentDietPlan | undefined | null,
  dayKey: DietDayKey,
  weekIndex = 0
): string | undefined => {
  if (!dietPlan) return undefined;
  const weekEntry = dietPlan.multiWeekPlans?.[weekIndex];
  if (weekEntry?.dayNotes && weekEntry.dayNotes[dayKey]) {
    return weekEntry.dayNotes[dayKey];
  }
  return dietPlan.dayNotes?.[dayKey];
};

export const buildWeeklyMealsFromPlan = (
  dietPlan?: StudentDietPlan | null
): Record<DietDayKey, PrescribedMealSlot[]> => {
  const baseMeals =
    dietPlan?.meals && dietPlan.meals.length > 0
      ? dietPlan.meals
      : createDefaultPrescribedMeals();

  const result = {} as Record<DietDayKey, PrescribedMealSlot[]>;
  DIET_DAY_ORDER.forEach((dayKey) => {
    const existingDay = dietPlan?.weeklyMeals?.[dayKey];
    const source = existingDay && existingDay.length > 0 ? existingDay : baseMeals;
    result[dayKey] = clonePrescribedMeals(source);
  });
  return result;
};

export const DIET_PLAN_SCOPE_ORDER: DietPlanScope[] = [
  'diario',
  'semanal',
  'quinzenal',
  'mensal',
  'personalizado',
];

export const DIET_PLAN_SCOPE_META: Record<
  DietPlanScope,
  {
    label: string;
    shortLabel: string;
    defaultTitle: string;
    description: string;
    defaultWeeks: number;
    defaultDays: number;
  }
> = {
  diario: {
    label: 'Diário',
    shortLabel: 'Diário',
    defaultTitle: 'Plano Alimentar Diário',
    description: 'Cardápio base único para seguir todos os dias',
    defaultWeeks: 1,
    defaultDays: 1,
  },
  semanal: {
    label: 'Semanal',
    shortLabel: 'Semanal',
    defaultTitle: 'Plano Alimentar Semanal',
    description: 'Cardápio de 7 dias (Seg–Dom)',
    defaultWeeks: 1,
    defaultDays: 7,
  },
  quinzenal: {
    label: 'Quinzenal',
    shortLabel: 'Quinzenal',
    defaultTitle: 'Plano Alimentar Quinzenal',
    description: 'Ciclo de 15 dias (2 semanas)',
    defaultWeeks: 2,
    defaultDays: 15,
  },
  mensal: {
    label: 'Mensal',
    shortLabel: 'Mensal',
    defaultTitle: 'Plano Alimentar Mensal',
    description: 'Periodização de 30 dias (4 semanas)',
    defaultWeeks: 4,
    defaultDays: 30,
  },
  personalizado: {
    label: 'Personalizado',
    shortLabel: 'Personalizado',
    defaultTitle: 'Protocolo Nutricional Personalizado',
    description: 'Duração e fases sob medida (ex: Prep / Peak Week)',
    defaultWeeks: 4,
    defaultDays: 28,
  },
};

export const getEffectiveCycleWeeksCount = (
  scope?: DietPlanScope,
  customWeeks?: number
): number => {
  const s = scope || 'semanal';
  if (s === 'diario' || s === 'semanal') return 1;
  if (s === 'quinzenal') return 2;
  if (s === 'mensal') return 4;
  return Math.min(12, Math.max(1, Math.round(Number(customWeeks) || 4)));
};

export const computeDefaultEndDateForScope = (
  startDateISO: string,
  scope: DietPlanScope,
  customWeeks?: number
): string => {
  if (!startDateISO) return '';
  if (scope === 'diario') return startDateISO;
  if (scope === 'semanal') return shiftLocalDateISO(startDateISO, 6);
  if (scope === 'quinzenal') return shiftLocalDateISO(startDateISO, 14);
  if (scope === 'mensal') return shiftLocalDateISO(startDateISO, 29);
  const wks = getEffectiveCycleWeeksCount(scope, customWeeks);
  return shiftLocalDateISO(startDateISO, wks * 7 - 1);
};

export const getDietScopeBadgeLabel = (dietPlan?: StudentDietPlan | null): string => {
  if (!dietPlan) return 'Semanal';
  const scope = dietPlan.scope || 'semanal';
  if (scope === 'personalizado') {
    return dietPlan.customScopeLabel?.trim() || 'Personalizado';
  }
  return DIET_PLAN_SCOPE_META[scope]?.label || 'Semanal';
};

export const getWeekIndexForDate = (
  dietPlan: StudentDietPlan | undefined | null,
  dateISO: string
): number => {
  if (!dietPlan) return 0;
  const totalWeeks = getEffectiveCycleWeeksCount(dietPlan.scope, dietPlan.cycleWeeks);
  if (totalWeeks <= 1) return 0;
  if (!dietPlan.startDate) return 0;

  const [sy, sm, sd] = dietPlan.startDate.split('-').map(Number);
  const [dy, dm, dd] = dateISO.split('-').map(Number);
  if (!sy || !sm || !sd || !dy || !dm || !dd) return 0;
  const startMs = new Date(sy, sm - 1, sd, 12, 0, 0).getTime();
  const targetMs = new Date(dy, dm - 1, dd, 12, 0, 0).getTime();
  const diffDays = Math.floor((targetMs - startMs) / 86_400_000);
  if (diffDays <= 0) return 0;
  return Math.min(totalWeeks - 1, Math.floor(diffDays / 7));
};

export const buildMultiWeekPlansFromPlan = (
  dietPlan?: StudentDietPlan | null,
  overrideWeeksCount?: number
): Record<number, { label?: string; weeklyMeals: Record<DietDayKey, PrescribedMealSlot[]>; dayNotes: Partial<Record<DietDayKey, string>> }> => {
  const totalWeeks = overrideWeeksCount ?? getEffectiveCycleWeeksCount(dietPlan?.scope, dietPlan?.cycleWeeks);
  const week0Meals = buildWeeklyMealsFromPlan(dietPlan);
  const week0Notes: Partial<Record<DietDayKey, string>> = { ...(dietPlan?.dayNotes || {}) };

  const result: Record<
    number,
    {
      label?: string;
      weeklyMeals: Record<DietDayKey, PrescribedMealSlot[]>;
      dayNotes: Partial<Record<DietDayKey, string>>;
    }
  > = {};

  for (let w = 0; w < totalWeeks; w += 1) {
    const existingWeek: DietWeekPlan | undefined = dietPlan?.multiWeekPlans?.[w];
    if (existingWeek) {
      const clonedMeals = {} as Record<DietDayKey, PrescribedMealSlot[]>;
      DIET_DAY_ORDER.forEach((dayKey) => {
        const src = existingWeek.weeklyMeals?.[dayKey];
        clonedMeals[dayKey] = clonePrescribedMeals(
          src && src.length > 0 ? src : week0Meals[dayKey]
        );
      });
      result[w] = {
        label: existingWeek.label || `Semana ${w + 1}`,
        weeklyMeals: clonedMeals,
        dayNotes: { ...(existingWeek.dayNotes || {}) },
      };
    } else {
      const clonedMeals = {} as Record<DietDayKey, PrescribedMealSlot[]>;
      DIET_DAY_ORDER.forEach((dayKey) => {
        clonedMeals[dayKey] = clonePrescribedMeals(week0Meals[dayKey]);
      });
      result[w] = {
        label: `Semana ${w + 1}`,
        weeklyMeals: clonedMeals,
        dayNotes: w === 0 ? { ...week0Notes } : {},
      };
    }
  }

  return result;
};

export const summarizeWeeklyDietPlan = (
  dietPlan?: StudentDietPlan | null,
  overrideWeeklyMeals?: Partial<Record<DietDayKey, PrescribedMealSlot[]>>,
  weekIndex = 0
) => {
  const perDay = {} as Record<DietDayKey, NutritionTotals>;
  let configuredDaysCount = 0;
  let sumKcal = 0;
  let sumProtein = 0;
  let sumCarbs = 0;
  let sumFat = 0;
  let sumFiber = 0;

  DIET_DAY_ORDER.forEach((dayKey) => {
    const dayMeals =
      overrideWeeklyMeals?.[dayKey] ?? getDietMealsForDay(dietPlan, dayKey, weekIndex);
    const totals = sumMealItems(dayMeals.flatMap((m) => m.items || []));
    perDay[dayKey] = totals;
    if (totals.itemsCount > 0) {
      configuredDaysCount += 1;
      sumKcal += totals.kcal;
      sumProtein += totals.protein;
      sumCarbs += totals.carbs;
      sumFat += totals.fat;
      sumFiber += totals.fiber;
    }
  });

  const divisor = Math.max(1, configuredDaysCount);
  return {
    perDay,
    configuredDaysCount,
    averages: {
      kcal: configuredDaysCount > 0 ? Math.round(sumKcal / divisor) : 0,
      protein: configuredDaysCount > 0 ? round1(sumProtein / divisor) : 0,
      carbs: configuredDaysCount > 0 ? round1(sumCarbs / divisor) : 0,
      fat: configuredDaysCount > 0 ? round1(sumFat / divisor) : 0,
      fiber: configuredDaysCount > 0 ? round1(sumFiber / divisor) : 0,
    },
  };
};

export const PRESET_MEAL_CATEGORY_ORDER: PresetMealCategory[] = [
  'cafe',
  'almoco_jantar',
  'lanches_pre',
  'ceia_proteico',
];

export const PRESET_MEAL_CATEGORY_META: Record<
  PresetMealCategory,
  { label: string; shortLabel: string }
> = {
  cafe: { label: 'Café da Manhã', shortLabel: 'Café' },
  almoco_jantar: { label: 'Almoço & Jantar', shortLabel: 'Almoço / Jantar' },
  lanches_pre: { label: 'Lanches & Pré-treino', shortLabel: 'Lanches / Pré' },
  ceia_proteico: { label: 'Ceia & Alta Proteína', shortLabel: 'Ceia / Proteico' },
};

const buildPresetItems = (
  specs: Array<{ foodId: string; quantity: number; unitIndex?: number }>
): MealFoodItem[] => {
  const items: MealFoodItem[] = [];
  specs.forEach((spec, idx) => {
    const food = findFoodById(spec.foodId);
    if (!food) return;
    const unit = food.units[spec.unitIndex ?? 0] || food.units[0];
    if (!unit) return;
    const computed = calculateFoodNutrition(
      food,
      spec.quantity,
      unit.grams,
      unit.label,
      `preset_${spec.foodId}_${idx}`
    );
    if (computed) items.push(computed);
  });
  return items;
};

export const PRESET_MEAL_TEMPLATES: PresetMealTemplate[] = [
  // Café da Manhã
  {
    id: 'preset_cafe_classico_pao_ovos',
    title: 'Pão Francês + Ovos Mexidos + Banana',
    category: 'cafe',
    period: 'cafe',
    defaultTime: '07:30',
    goalTag: 'Equilibrado',
    description: 'Café clássico brasileiro com carboidrato rápido, proteína e fruta.',
    substitutions: '1 pão francês = 2 fatias de pão integral ou 60g de tapioca',
    items: buildPresetItems([
      { foodId: 'pao_frances', quantity: 1, unitIndex: 0 },
      { foodId: 'ovo_inteiro_cozido', quantity: 3, unitIndex: 0 },
      { foodId: 'banana_prata', quantity: 1, unitIndex: 0 },
      { foodId: 'cafe_preto_sem_acucar', quantity: 1, unitIndex: 2 },
    ]),
  },
  {
    id: 'preset_cafe_mingau_aveia_whey',
    title: 'Mingau Proteico de Aveia c/ Whey e Morango',
    category: 'cafe',
    period: 'cafe',
    defaultTime: '07:30',
    goalTag: 'Rápido · Alta Proteína',
    description: 'Digestão fácil e alta densidade proteica para manhãs corridas.',
    substitutions: '100g morango = 1 banana prata média',
    items: buildPresetItems([
      { foodId: 'aveia_flocos', quantity: 40, unitIndex: 0 },
      { foodId: 'whey_protein_concentrado', quantity: 1, unitIndex: 0 },
      { foodId: 'morango', quantity: 100, unitIndex: 0 },
      { foodId: 'pasta_amendoim', quantity: 15, unitIndex: 0 },
    ]),
  },
  {
    id: 'preset_cafe_tapioca_ovos_queijo',
    title: 'Tapioca c/ Ovos, Queijo Minas + Mamão',
    category: 'cafe',
    period: 'cafe',
    defaultTime: '07:30',
    goalTag: 'Sem Glúten · Leve',
    description: 'Ótima opção sem glúten com bom aporte de cálcio e fibras.',
    substitutions: '60g goma de tapioca = 2 fatias de pão de forma integral',
    items: buildPresetItems([
      { foodId: 'tapioca_goma', quantity: 60, unitIndex: 0 },
      { foodId: 'ovo_inteiro_cozido', quantity: 2, unitIndex: 0 },
      { foodId: 'queijo_minas_frescal', quantity: 30, unitIndex: 0 },
      { foodId: 'mamao_papaya', quantity: 150, unitIndex: 0 },
    ]),
  },
  {
    id: 'preset_cafe_cutting_integral_cottage',
    title: 'Pão Integral + Cottage + Ovos & Claras',
    category: 'cafe',
    period: 'cafe',
    defaultTime: '07:30',
    goalTag: 'Cutting · Saciedade',
    description: 'Baixa caloria, rico em fibras e proteína magra para controle de apetite.',
    items: buildPresetItems([
      { foodId: 'pao_forma_integral', quantity: 2, unitIndex: 0 },
      { foodId: 'cottage', quantity: 60, unitIndex: 0 },
      { foodId: 'ovo_inteiro_cozido', quantity: 2, unitIndex: 0 },
      { foodId: 'clara_ovo', quantity: 2, unitIndex: 0 },
      { foodId: 'cafe_preto_sem_acucar', quantity: 1, unitIndex: 2 },
    ]),
  },

  // Almoço & Jantar
  {
    id: 'preset_almoco_frango_arroz_feijao',
    title: 'Frango Grelhado + Arroz + Feijão + Brócolis',
    category: 'almoco_jantar',
    period: 'almoco',
    defaultTime: '12:30',
    goalTag: 'Hipertrofia Clássico',
    description: 'Prato base de musculação com aminoácidos completos e micronutrientes.',
    substitutions: '150g frango = 150g tilápia ou 130g patinho moído',
    items: buildPresetItems([
      { foodId: 'frango_peito_grelhado', quantity: 150, unitIndex: 0 },
      { foodId: 'arroz_branco_cozido', quantity: 180, unitIndex: 0 },
      { foodId: 'feijao_carioca_cozido', quantity: 100, unitIndex: 0 },
      { foodId: 'brocolis_cozido', quantity: 100, unitIndex: 0 },
      { foodId: 'azeite_oliva', quantity: 1, unitIndex: 2 },
    ]),
  },
  {
    id: 'preset_almoco_patinho_arroz_salada',
    title: 'Patinho Moído + Arroz Branco + Feijão + Salada',
    category: 'almoco_jantar',
    period: 'almoco',
    defaultTime: '12:30',
    goalTag: 'Força & Ferro',
    description: 'Carne vermelha magra rica em creatina natural, ferro e zinco.',
    substitutions: '150g arroz branco = 200g batata-doce ou 130g mandioca',
    items: buildPresetItems([
      { foodId: 'patinho_moido_cozido', quantity: 150, unitIndex: 0 },
      { foodId: 'arroz_branco_cozido', quantity: 160, unitIndex: 0 },
      { foodId: 'feijao_preto_cozido', quantity: 90, unitIndex: 0 },
      { foodId: 'alface_americana', quantity: 60, unitIndex: 0 },
      { foodId: 'tomate_cru', quantity: 100, unitIndex: 0 },
      { foodId: 'azeite_oliva', quantity: 1, unitIndex: 2 },
    ]),
  },
  {
    id: 'preset_jantar_tilapia_batata_doce',
    title: 'Tilápia Grelhada + Batata-Doce + Brócolis',
    category: 'almoco_jantar',
    period: 'jantar',
    defaultTime: '20:30',
    goalTag: 'Cutting · Digestão Leve',
    description: 'Refeição noturna enxuta, proteica e com carboidrato de baixo índice glicêmico.',
    substitutions: '150g batata-doce = 220g batata inglesa ou 120g arroz cozido',
    items: buildPresetItems([
      { foodId: 'tilapia_grelhada', quantity: 160, unitIndex: 0 },
      { foodId: 'batata_doce_cozida', quantity: 150, unitIndex: 0 },
      { foodId: 'brocolis_cozido', quantity: 120, unitIndex: 0 },
      { foodId: 'azeite_oliva', quantity: 1, unitIndex: 2 },
    ]),
  },
  {
    id: 'preset_almoco_bulking_alcatra_mandioca',
    title: 'Alcatra Grelhada + Mandioca + Arroz',
    category: 'almoco_jantar',
    period: 'almoco',
    defaultTime: '12:30',
    goalTag: 'Bulking · Superávit',
    description: 'Alta densidade energética para ganho de massa e treinos pesados.',
    items: buildPresetItems([
      { foodId: 'alcatra_grelhada', quantity: 160, unitIndex: 0 },
      { foodId: 'arroz_branco_cozido', quantity: 220, unitIndex: 0 },
      { foodId: 'mandioca_cozida', quantity: 150, unitIndex: 0 },
      { foodId: 'tomate_cru', quantity: 100, unitIndex: 0 },
    ]),
  },
  {
    id: 'preset_jantar_macarrao_frango',
    title: 'Macarrão + Peito de Frango Desfiado + Azeite',
    category: 'almoco_jantar',
    period: 'jantar',
    defaultTime: '20:30',
    goalTag: 'Pós-Treino Sólido',
    description: 'Reposição rápida de glicogênio muscular pós-treino com ótima palatabilidade.',
    items: buildPresetItems([
      { foodId: 'macarrao_cozido', quantity: 220, unitIndex: 0 },
      { foodId: 'frango_peito_grelhado', quantity: 150, unitIndex: 0 },
      { foodId: 'abobrinha_cozida', quantity: 100, unitIndex: 0 },
      { foodId: 'azeite_oliva', quantity: 1, unitIndex: 2 },
    ]),
  },
  {
    id: 'preset_jantar_salmao_arroz_integral',
    title: 'Salmão Grelhado + Arroz Integral + Abobrinha',
    category: 'almoco_jantar',
    period: 'jantar',
    defaultTime: '20:30',
    goalTag: 'Ômega-3 · Recuperação',
    description: 'Rico em ácidos graxos essenciais para recuperação articular e muscular.',
    items: buildPresetItems([
      { foodId: 'salmao_grelhado', quantity: 140, unitIndex: 0 },
      { foodId: 'arroz_integral_cozido', quantity: 150, unitIndex: 0 },
      { foodId: 'abobrinha_cozida', quantity: 120, unitIndex: 0 },
    ]),
  },

  // Lanches & Pré-treino
  {
    id: 'preset_pre_banana_aveia_pasta_whey',
    title: 'Banana + Aveia + Pasta de Amendoim + Whey',
    category: 'lanches_pre',
    period: 'extra',
    defaultTime: '17:30',
    goalTag: 'Pré-Treino Energia',
    description: 'Energia sustentada para treinos intensos sem desconforto gástrico.',
    items: buildPresetItems([
      { foodId: 'banana_prata', quantity: 2, unitIndex: 0 },
      { foodId: 'aveia_flocos', quantity: 30, unitIndex: 0 },
      { foodId: 'pasta_amendoim', quantity: 15, unitIndex: 0 },
      { foodId: 'whey_protein_concentrado', quantity: 1, unitIndex: 0 },
    ]),
  },
  {
    id: 'preset_lanche_sanduiche_frango',
    title: 'Sanduíche Integral de Frango c/ Requeijão Light',
    category: 'lanches_pre',
    period: 'lanches',
    defaultTime: '16:00',
    goalTag: 'Prático · Trabalho',
    description: 'Fácil de transportar na marmita ou mochila durante o dia.',
    substitutions: '100g frango desfiado = 1 lata (120g) de atum em água',
    items: buildPresetItems([
      { foodId: 'pao_forma_integral', quantity: 2, unitIndex: 0 },
      { foodId: 'frango_peito_grelhado', quantity: 100, unitIndex: 0 },
      { foodId: 'requeijao_light', quantity: 20, unitIndex: 0 },
      { foodId: 'alface_americana', quantity: 30, unitIndex: 0 },
    ]),
  },
  {
    id: 'preset_lanche_iogurte_whey_morango',
    title: 'Iogurte Natural + Whey + Morango + Granola',
    category: 'lanches_pre',
    period: 'lanches',
    defaultTime: '16:00',
    goalTag: 'Refrescante · Proteico',
    description: 'Lanche doce controlado, excelente alternativa para vontade de doce.',
    items: buildPresetItems([
      { foodId: 'iogurte_natural_desnatado', quantity: 1, unitIndex: 1 },
      { foodId: 'whey_protein_concentrado', quantity: 1, unitIndex: 0 },
      { foodId: 'morango', quantity: 100, unitIndex: 0 },
      { foodId: 'granola_tradicional', quantity: 20, unitIndex: 0 },
    ]),
  },
  {
    id: 'preset_pre_cuscuz_ovos_minas',
    title: 'Cuscuz c/ Ovos Mexidos & Queijo Minas',
    category: 'lanches_pre',
    period: 'extra',
    defaultTime: '17:30',
    goalTag: 'Pré-Treino Regional',
    description: 'Carboidrato limpo de rápida absorção com proteína de alta qualidade.',
    items: buildPresetItems([
      { foodId: 'cuscuz_milho', quantity: 150, unitIndex: 0 },
      { foodId: 'ovo_inteiro_cozido', quantity: 3, unitIndex: 0 },
      { foodId: 'queijo_minas_frescal', quantity: 30, unitIndex: 0 },
    ]),
  },

  // Ceia & Alta Proteína
  {
    id: 'preset_ceia_abacate_whey_castanha',
    title: 'Creme de Abacate c/ Whey & Castanha',
    category: 'ceia_proteico',
    period: 'extra',
    defaultTime: '22:30',
    goalTag: 'Ceia Low Carb',
    description: 'Gorduras boas e proteína de absorção gradual para a noite.',
    items: buildPresetItems([
      { foodId: 'abacate', quantity: 100, unitIndex: 0 },
      { foodId: 'whey_protein_isolado', quantity: 1, unitIndex: 0 },
      { foodId: 'castanha_para', quantity: 3, unitIndex: 0 },
    ]),
  },
  {
    id: 'preset_ceia_ovos_cottage_maca',
    title: 'Ovos Cozidos + Cottage + Maçã',
    category: 'ceia_proteico',
    period: 'extra',
    defaultTime: '22:30',
    goalTag: 'Prático · Saciedade',
    description: 'Combinação simples com digestão lenta e ótima saciedade noturna.',
    items: buildPresetItems([
      { foodId: 'ovo_inteiro_cozido', quantity: 2, unitIndex: 0 },
      { foodId: 'cottage', quantity: 60, unitIndex: 0 },
      { foodId: 'maca_fuji', quantity: 1, unitIndex: 0 },
    ]),
  },
];

// --- Modelos de Dieta Pronta (Diário / Semanal / Cetogênica / Ciclo de Carboidratos 2x1 e 3x1) ---

export const scaleMealFoodItems = (
  items: MealFoodItem[],
  scaleFactor: number
): MealFoodItem[] => {
  const safeFactor = Math.max(0.4, Math.min(2.5, scaleFactor || 1));
  return items.map((item) => {
    const dbFood = findFoodById(item.foodId);
    const isCountUnit = item.unitGrams > 1;
    let nextQty: number;
    if (isCountUnit) {
      nextQty = Math.max(0.5, Math.round(item.quantity * safeFactor * 2) / 2);
    } else {
      const raw = item.quantity * safeFactor;
      nextQty = raw >= 20 ? Math.max(5, Math.round(raw / 5) * 5) : Math.max(1, Math.round(raw));
    }

    if (dbFood) {
      const recalculated = calculateFoodNutrition(
        dbFood,
        nextQty,
        item.unitGrams,
        item.unitLabel,
        uid()
      );
      if (recalculated) return recalculated;
    }

    const ratio = nextQty / Math.max(0.1, item.quantity);
    return {
      ...item,
      id: uid(),
      quantity: round1(nextQty),
      gramsEquivalent: round1(item.gramsEquivalent * ratio),
      kcal: Math.round(item.kcal * ratio),
      protein: round1(item.protein * ratio),
      carbs: round1(item.carbs * ratio),
      fat: round1(item.fat * ratio),
      fiber: round1(item.fiber * ratio),
    };
  });
};

export const scalePrescribedMeals = (
  meals: PrescribedMealSlot[],
  scaleFactor: number
): PrescribedMealSlot[] =>
  meals.map((slot) => ({
    ...slot,
    id: `diet_${uid()}`,
    items: scaleMealFoodItems(slot.items || [], scaleFactor),
    options: slot.options
      ? slot.options.map((opt) => ({
          ...opt,
          id: `opt_${uid()}`,
          items: scaleMealFoodItems(opt.items || [], scaleFactor),
        }))
      : undefined,
  }));

type DayBlueprintSlot = {
  period: MealPeriod;
  title: string;
  time: string;
  notes?: string;
  substitutions?: string;
  foods: Array<{ foodId: string; quantity: number; unitIndex?: number }>;
  options?: Array<{
    label: string;
    notes?: string;
    foods: Array<{ foodId: string; quantity: number; unitIndex?: number }>;
  }>;
};

const instantiateDaySlots = (slots: DayBlueprintSlot[]): PrescribedMealSlot[] =>
  slots.map((slot, idx) => ({
    id: `tpl_${idx}_${uid()}`,
    period: slot.period,
    title: slot.title,
    time: slot.time,
    notes: slot.notes,
    substitutions: slot.substitutions,
    items: buildPresetItems(slot.foods),
    options: slot.options?.map((opt, optIdx) => ({
      id: `tpl_opt_${idx}_${optIdx}_${uid()}`,
      label: opt.label,
      notes: opt.notes,
      items: buildPresetItems(opt.foods),
    })),
  }));

const repeatSingleDayForWeek = (
  slots: DayBlueprintSlot[]
): Record<DietDayKey, PrescribedMealSlot[]> => {
  const result = {} as Record<DietDayKey, PrescribedMealSlot[]>;
  DIET_DAY_ORDER.forEach((day) => {
    result[day] = instantiateDaySlots(slots);
  });
  return result;
};

// Shared Low / Moderate / High Carb day templates used to build 2x1 and 3x1 Carb Cycling
const CARB_CYCLE_LOW_DAY: DayBlueprintSlot[] = [
  {
    period: 'cafe',
    title: 'Café da Manhã · Low Carb',
    time: '07:30',
    notes: 'Foco em proteína e gorduras boas para manter insulina estável pela manhã.',
    foods: [
      { foodId: 'ovo_inteiro_cozido', quantity: 3, unitIndex: 0 },
      { foodId: 'queijo_minas_frescal', quantity: 40, unitIndex: 0 },
      { foodId: 'abacate', quantity: 70, unitIndex: 0 },
      { foodId: 'cafe_preto_sem_acucar', quantity: 1, unitIndex: 2 },
    ],
    options: [
      {
        label: 'Opção 2 · Omelete c/ Espinafre e Cottage',
        foods: [
          { foodId: 'ovo_inteiro_cozido', quantity: 3, unitIndex: 0 },
          { foodId: 'cottage', quantity: 60, unitIndex: 0 },
          { foodId: 'espinafre_refogado', quantity: 80, unitIndex: 0 },
        ],
      },
    ],
  },
  {
    period: 'almoco',
    title: 'Almoço · Dia Low Carb',
    time: '12:30',
    substitutions: '160g frango = 150g patinho moído ou 180g tilápia grelhada',
    foods: [
      { foodId: 'frango_peito_grelhado', quantity: 160, unitIndex: 0 },
      { foodId: 'arroz_branco_cozido', quantity: 70, unitIndex: 0 },
      { foodId: 'brocolis_cozido', quantity: 140, unitIndex: 0 },
      { foodId: 'alface_americana', quantity: 70, unitIndex: 0 },
      { foodId: 'azeite_oliva', quantity: 1, unitIndex: 1 },
    ],
  },
  {
    period: 'lanches',
    title: 'Lanche da Tarde · Proteína + Oleaginosas',
    time: '16:30',
    foods: [
      { foodId: 'whey_protein_isolado', quantity: 1, unitIndex: 0 },
      { foodId: 'iogurte_grego_natural', quantity: 100, unitIndex: 0 },
      { foodId: 'nozes_cruas', quantity: 20, unitIndex: 0 },
    ],
  },
  {
    period: 'jantar',
    title: 'Jantar · Low Carb Noturno',
    time: '20:30',
    notes: 'Carboidratos concentrados em vegetais fibrosos.',
    foods: [
      { foodId: 'salmao_grelhado', quantity: 150, unitIndex: 0 },
      { foodId: 'abobora_cabotia_cozida', quantity: 120, unitIndex: 0 },
      { foodId: 'abobrinha_cozida', quantity: 130, unitIndex: 0 },
      { foodId: 'azeite_oliva', quantity: 1, unitIndex: 2 },
    ],
    options: [
      {
        label: 'Opção 2 · Patinho Moído c/ Legumes',
        foods: [
          { foodId: 'patinho_moido_cozido', quantity: 150, unitIndex: 0 },
          { foodId: 'couve_flor_cozida', quantity: 150, unitIndex: 0 },
          { foodId: 'azeite_oliva', quantity: 1, unitIndex: 1 },
        ],
      },
    ],
  },
];

const CARB_CYCLE_HIGH_DAY: DayBlueprintSlot[] = [
  {
    period: 'cafe',
    title: 'Café da Manhã · High Carb (Refeed)',
    time: '07:30',
    notes: 'Dia de recarga de glicogênio: reduza gorduras adicionadas e priorize carboidratos limpos.',
    foods: [
      { foodId: 'pao_forma_tradicional', quantity: 3, unitIndex: 0 },
      { foodId: 'clara_ovo', quantity: 4, unitIndex: 0 },
      { foodId: 'ovo_inteiro_cozido', quantity: 1, unitIndex: 0 },
      { foodId: 'banana_prata', quantity: 1.5, unitIndex: 0 },
      { foodId: 'mel_abelha', quantity: 15, unitIndex: 0 },
    ],
    options: [
      {
        label: 'Opção 2 · Mingau High Carb de Aveia + Whey',
        foods: [
          { foodId: 'aveia_flocos', quantity: 70, unitIndex: 0 },
          { foodId: 'whey_protein_concentrado', quantity: 1, unitIndex: 0 },
          { foodId: 'banana_nanica', quantity: 1, unitIndex: 0 },
          { foodId: 'mel_abelha', quantity: 15, unitIndex: 0 },
        ],
      },
    ],
  },
  {
    period: 'almoco',
    title: 'Almoço · High Carb',
    time: '12:30',
    substitutions: '300g arroz = 350g macarrão cozido ou 380g batata inglesa',
    foods: [
      { foodId: 'frango_peito_grelhado', quantity: 150, unitIndex: 0 },
      { foodId: 'arroz_branco_cozido', quantity: 300, unitIndex: 0 },
      { foodId: 'feijao_carioca_cozido', quantity: 120, unitIndex: 0 },
      { foodId: 'tomate_cru', quantity: 100, unitIndex: 0 },
    ],
  },
  {
    period: 'extra',
    title: 'Pré-Treino · Alta Energia',
    time: '17:00',
    foods: [
      { foodId: 'tapioca_goma', quantity: 80, unitIndex: 0 },
      { foodId: 'whey_protein_concentrado', quantity: 1, unitIndex: 0 },
      { foodId: 'manga_palmer', quantity: 150, unitIndex: 0 },
    ],
  },
  {
    period: 'jantar',
    title: 'Jantar · Pós-Treino High Carb',
    time: '20:30',
    foods: [
      { foodId: 'tilapia_grelhada', quantity: 160, unitIndex: 0 },
      { foodId: 'macarrao_cozido', quantity: 280, unitIndex: 0 },
      { foodId: 'cenoura_cozida', quantity: 100, unitIndex: 0 },
    ],
    options: [
      {
        label: 'Opção 2 · Patinho c/ Mandioca',
        foods: [
          { foodId: 'patinho_moido_cozido', quantity: 140, unitIndex: 0 },
          { foodId: 'mandioca_cozida', quantity: 260, unitIndex: 0 },
          { foodId: 'brocolis_cozido', quantity: 100, unitIndex: 0 },
        ],
      },
    ],
  },
];

const CARB_CYCLE_MODERATE_DAY: DayBlueprintSlot[] = [
  {
    period: 'cafe',
    title: 'Café da Manhã · Carbo Moderado',
    time: '08:00',
    foods: [
      { foodId: 'pao_forma_integral', quantity: 2, unitIndex: 0 },
      { foodId: 'ovo_inteiro_cozido', quantity: 3, unitIndex: 0 },
      { foodId: 'mamao_papaya', quantity: 150, unitIndex: 0 },
    ],
  },
  {
    period: 'almoco',
    title: 'Almoço · Carbo Moderado',
    time: '12:30',
    foods: [
      { foodId: 'patinho_moido_cozido', quantity: 150, unitIndex: 0 },
      { foodId: 'arroz_parboilizado_cozido', quantity: 180, unitIndex: 0 },
      { foodId: 'feijao_preto_cozido', quantity: 90, unitIndex: 0 },
      { foodId: 'brocolis_cozido', quantity: 100, unitIndex: 0 },
      { foodId: 'azeite_oliva', quantity: 1, unitIndex: 2 },
    ],
  },
  {
    period: 'lanches',
    title: 'Lanche da Tarde',
    time: '16:30',
    foods: [
      { foodId: 'iogurte_natural_desnatado', quantity: 170, unitIndex: 0 },
      { foodId: 'whey_protein_concentrado', quantity: 1, unitIndex: 0 },
      { foodId: 'banana_prata', quantity: 1, unitIndex: 0 },
    ],
  },
  {
    period: 'jantar',
    title: 'Jantar · Equilibrado',
    time: '20:30',
    foods: [
      { foodId: 'frango_peito_grelhado', quantity: 150, unitIndex: 0 },
      { foodId: 'batata_doce_cozida', quantity: 180, unitIndex: 0 },
      { foodId: 'alface_americana', quantity: 60, unitIndex: 0 },
      { foodId: 'azeite_oliva', quantity: 1, unitIndex: 2 },
    ],
  },
];

export const READY_DIET_CATEGORY_ORDER: Array<ReadyDietCategory | 'all'> = [
  'all',
  'emagrecimento',
  'cutting',
  'hipertrofia',
  'manutencao',
  'bulking',
  'cetogenica',
  'ciclo_carbo',
];

export const READY_DIET_CATEGORY_LABELS: Record<ReadyDietCategory | 'all', string> = {
  all: 'Todos os Modelos',
  emagrecimento: 'Emagrecimento',
  cutting: 'Cutting / Definição',
  hipertrofia: 'Hipertrofia',
  manutencao: 'Manutenção',
  bulking: 'Bulking',
  cetogenica: 'Cetogênica',
  ciclo_carbo: 'Ciclo de Carboidratos (2×1 / 3×1)',
};

export const READY_DIET_PLAN_TEMPLATES: ReadyDietPlanTemplate[] = [
  {
    id: 'modelo_emagrecimento',
    title: 'Protocolo Emagrecimento Sustentável (Tabela TACO)',
    category: 'emagrecimento',
    badge: 'Emagrecimento',
    objectiveSummary: '~1.800 kcal/dia · Alta saciedade e volume alimentar',
    description:
      'Déficit calórico moderado com alimentos naturais da Tabela TACO, alto teor de fibras e proteína distribuída ao longo do dia.',
    scope: 'semanal',
    macroSplitLabel: '34% Prot · 38% Carb · 28% Gord',
    baseWeightKg: 78,
    baseCalories: 1800,
    version: 2,
    generalNotes:
      'Priorize vegetais à vontade nas refeições principais, ingestão mínima de 35ml/kg de água e evite calorias líquidas.',
    weeklyMeals: repeatSingleDayForWeek([
      {
        period: 'cafe',
        title: 'Café da Manhã · Saciedade',
        time: '07:30',
        substitutions: '2 fatias pão integral = 60g goma de tapioca ou 150g cuscuz',
        foods: [
          { foodId: 'pao_forma_integral', quantity: 2, unitIndex: 0 },
          { foodId: 'ovo_inteiro_cozido', quantity: 2, unitIndex: 0 },
          { foodId: 'cottage', quantity: 40, unitIndex: 0 },
          { foodId: 'mamao_papaya', quantity: 150, unitIndex: 0 },
          { foodId: 'cafe_preto_sem_acucar', quantity: 1, unitIndex: 2 },
        ],
        options: [
          {
            label: 'Opção 2 · Tapioca Proteica c/ Queijo Minas',
            foods: [
              { foodId: 'tapioca_goma', quantity: 50, unitIndex: 0 },
              { foodId: 'ovo_inteiro_cozido', quantity: 2, unitIndex: 0 },
              { foodId: 'queijo_minas_frescal', quantity: 30, unitIndex: 0 },
              { foodId: 'morango', quantity: 120, unitIndex: 0 },
            ],
          },
        ],
      },
      {
        period: 'almoco',
        title: 'Almoço · TACO Equilibrado',
        time: '12:30',
        substitutions: '120g arroz = 160g batata-doce ou 200g batata inglesa',
        foods: [
          { foodId: 'frango_peito_grelhado', quantity: 140, unitIndex: 0 },
          { foodId: 'arroz_parboilizado_cozido', quantity: 120, unitIndex: 0 },
          { foodId: 'feijao_carioca_cozido', quantity: 90, unitIndex: 0 },
          { foodId: 'brocolis_cozido', quantity: 110, unitIndex: 0 },
          { foodId: 'tomate_cru', quantity: 100, unitIndex: 0 },
          { foodId: 'azeite_oliva', quantity: 1, unitIndex: 2 },
        ],
        options: [
          {
            label: 'Opção 2 · Patinho + Arroz + Salada',
            foods: [
              { foodId: 'patinho_moido_cozido', quantity: 130, unitIndex: 0 },
              { foodId: 'arroz_branco_cozido', quantity: 120, unitIndex: 0 },
              { foodId: 'feijao_preto_cozido', quantity: 90, unitIndex: 0 },
              { foodId: 'alface_americana', quantity: 60, unitIndex: 0 },
              { foodId: 'azeite_oliva', quantity: 1, unitIndex: 2 },
            ],
          },
        ],
      },
      {
        period: 'lanches',
        title: 'Lanche da Tarde · Fruta & Proteína',
        time: '16:00',
        foods: [
          { foodId: 'iogurte_natural_desnatado', quantity: 170, unitIndex: 0 },
          { foodId: 'whey_protein_concentrado', quantity: 1, unitIndex: 0 },
          { foodId: 'goiaba_vermelha', quantity: 1, unitIndex: 0 },
          { foodId: 'semente_chia', quantity: 10, unitIndex: 0 },
        ],
      },
      {
        period: 'jantar',
        title: 'Jantar · Leve & Fibroso',
        time: '20:00',
        foods: [
          { foodId: 'tilapia_grelhada', quantity: 150, unitIndex: 0 },
          { foodId: 'abobora_cabotia_cozida', quantity: 150, unitIndex: 0 },
          { foodId: 'vagem_cozida', quantity: 100, unitIndex: 0 },
          { foodId: 'azeite_oliva', quantity: 1, unitIndex: 2 },
        ],
        options: [
          {
            label: 'Opção 2 · Omelete de Frango c/ Salada',
            foods: [
              { foodId: 'frango_peito_grelhado', quantity: 120, unitIndex: 0 },
              { foodId: 'ovo_inteiro_cozido', quantity: 2, unitIndex: 0 },
              { foodId: 'abobrinha_cozida', quantity: 120, unitIndex: 0 },
              { foodId: 'pepino_cru', quantity: 100, unitIndex: 0 },
            ],
          },
        ],
      },
    ]),
  },
  {
    id: 'modelo_cutting',
    title: 'Protocolo Cutting · Definição & Preservação Muscular',
    category: 'cutting',
    badge: 'Cutting',
    objectiveSummary: '~1.650 kcal/dia · Proteína elevada (2,2g+/kg) · Carbo ajustado',
    description:
      'Estratégia para perda de gordura mantendo massa magra e força nos treinos, com carboidratos concentrados no pré e pós-treino.',
    scope: 'semanal',
    macroSplitLabel: '42% Prot · 32% Carb · 26% Gord',
    baseWeightKg: 75,
    baseCalories: 1650,
    restrictionTags: ['sem_lactose'],
    version: 2,
    generalNotes:
      'Mantenha o consumo de proteína alto em todas as refeições. Use temperos naturais, limão e ervas; respeite as porções de azeite.',
    weeklyMeals: repeatSingleDayForWeek([
      {
        period: 'cafe',
        title: 'Café da Manhã · Cutting',
        time: '07:30',
        foods: [
          { foodId: 'ovo_inteiro_cozido', quantity: 2, unitIndex: 0 },
          { foodId: 'clara_ovo', quantity: 3, unitIndex: 0 },
          { foodId: 'pao_forma_integral', quantity: 2, unitIndex: 0 },
          { foodId: 'morango', quantity: 120, unitIndex: 0 },
          { foodId: 'cafe_preto_sem_acucar', quantity: 1, unitIndex: 2 },
        ],
      },
      {
        period: 'almoco',
        title: 'Almoço · Cutting TACO',
        time: '12:30',
        foods: [
          { foodId: 'frango_peito_grelhado', quantity: 160, unitIndex: 0 },
          { foodId: 'arroz_branco_cozido', quantity: 110, unitIndex: 0 },
          { foodId: 'feijao_carioca_cozido', quantity: 70, unitIndex: 0 },
          { foodId: 'brocolis_cozido', quantity: 130, unitIndex: 0 },
          { foodId: 'alface_americana', quantity: 60, unitIndex: 0 },
          { foodId: 'azeite_oliva', quantity: 1, unitIndex: 2 },
        ],
      },
      {
        period: 'lanches',
        title: 'Pré-Treino / Tarde',
        time: '16:30',
        foods: [
          { foodId: 'whey_protein_isolado', quantity: 1, unitIndex: 0 },
          { foodId: 'banana_prata', quantity: 1, unitIndex: 0 },
          { foodId: 'pasta_amendoim', quantity: 10, unitIndex: 0 },
        ],
      },
      {
        period: 'jantar',
        title: 'Jantar · Pós-Treino Enxuto',
        time: '20:30',
        foods: [
          { foodId: 'merluza_cozida', quantity: 170, unitIndex: 0 },
          { foodId: 'batata_doce_cozida', quantity: 140, unitIndex: 0 },
          { foodId: 'couve_flor_cozida', quantity: 120, unitIndex: 0 },
          { foodId: 'azeite_oliva', quantity: 1, unitIndex: 2 },
        ],
      },
      {
        period: 'extra',
        title: 'Ceia · Controle de Fome',
        time: '22:30',
        foods: [
          { foodId: 'cottage', quantity: 80, unitIndex: 0 },
          { foodId: 'castanha_para', quantity: 3, unitIndex: 0 },
        ],
      },
    ]),
  },
  {
    id: 'modelo_hipertrofia',
    title: 'Protocolo Hipertrofia · Lean Bulk Controlado',
    category: 'hipertrofia',
    badge: 'Hipertrofia',
    objectiveSummary: '~2.650 kcal/dia · Superávit limpo para ganho de massa',
    description:
      'Plano equilibrado em 5 refeições para máxima síntese proteica e reposição contínua de glicogênio muscular sem acúmulo excessivo de gordura.',
    scope: 'semanal',
    macroSplitLabel: '28% Prot · 48% Carb · 24% Gord',
    baseWeightKg: 78,
    baseCalories: 2650,
    version: 2,
    generalNotes:
      'Não pule a refeição pré-treino. Mantenha creatina 5g/dia junto à maior refeição de carboidratos.',
    weeklyMeals: repeatSingleDayForWeek([
      {
        period: 'cafe',
        title: 'Café da Manhã · Hipertrofia',
        time: '07:30',
        foods: [
          { foodId: 'pao_frances', quantity: 1, unitIndex: 0 },
          { foodId: 'ovo_inteiro_cozido', quantity: 3, unitIndex: 0 },
          { foodId: 'queijo_minas_frescal', quantity: 30, unitIndex: 0 },
          { foodId: 'banana_prata', quantity: 1, unitIndex: 0 },
          { foodId: 'leite_desnatado', quantity: 200, unitIndex: 0 },
        ],
        options: [
          {
            label: 'Opção 2 · Mingau Proteico de Aveia',
            foods: [
              { foodId: 'aveia_flocos', quantity: 50, unitIndex: 0 },
              { foodId: 'whey_protein_concentrado', quantity: 1, unitIndex: 0 },
              { foodId: 'banana_nanica', quantity: 1, unitIndex: 0 },
              { foodId: 'pasta_amendoim', quantity: 15, unitIndex: 0 },
            ],
          },
        ],
      },
      {
        period: 'almoco',
        title: 'Almoço · Base Brasileira TACO',
        time: '12:30',
        foods: [
          { foodId: 'frango_peito_grelhado', quantity: 160, unitIndex: 0 },
          { foodId: 'arroz_branco_cozido', quantity: 220, unitIndex: 0 },
          { foodId: 'feijao_carioca_cozido', quantity: 110, unitIndex: 0 },
          { foodId: 'brocolis_cozido', quantity: 100, unitIndex: 0 },
          { foodId: 'azeite_oliva', quantity: 1, unitIndex: 1 },
        ],
      },
      {
        period: 'lanches',
        title: 'Pré-Treino Sólido',
        time: '16:30',
        foods: [
          { foodId: 'cuscuz_milho', quantity: 160, unitIndex: 0 },
          { foodId: 'ovo_inteiro_cozido', quantity: 2, unitIndex: 0 },
          { foodId: 'whey_protein_concentrado', quantity: 1, unitIndex: 0 },
          { foodId: 'maca_fuji', quantity: 1, unitIndex: 0 },
        ],
        options: [
          {
            label: 'Opção 2 · Shake de Banana + Aveia + Whey',
            foods: [
              { foodId: 'banana_prata', quantity: 2, unitIndex: 0 },
              { foodId: 'aveia_flocos', quantity: 40, unitIndex: 0 },
              { foodId: 'whey_protein_concentrado', quantity: 1, unitIndex: 0 },
              { foodId: 'pasta_amendoim', quantity: 15, unitIndex: 0 },
            ],
          },
        ],
      },
      {
        period: 'jantar',
        title: 'Jantar · Pós-Treino Sólido',
        time: '20:30',
        foods: [
          { foodId: 'patinho_moido_cozido', quantity: 160, unitIndex: 0 },
          { foodId: 'macarrao_cozido', quantity: 230, unitIndex: 0 },
          { foodId: 'cenoura_cozida', quantity: 90, unitIndex: 0 },
          { foodId: 'azeite_oliva', quantity: 1, unitIndex: 2 },
        ],
      },
      {
        period: 'extra',
        title: 'Ceia Proteica',
        time: '22:30',
        foods: [
          { foodId: 'iogurte_grego_natural', quantity: 150, unitIndex: 0 },
          { foodId: 'castanha_para', quantity: 4, unitIndex: 0 },
          { foodId: 'kiwi', quantity: 1, unitIndex: 0 },
        ],
      },
    ]),
  },
  {
    id: 'modelo_bulking',
    title: 'Protocolo Bulking · Alto Superávit & Força Máxima',
    category: 'bulking',
    badge: 'Bulking',
    objectiveSummary: '~3.350 kcal/dia · Alta densidade calórica e fácil digestão',
    description:
      'Indicado para atletas em fase de volume intenso, ectomorfos ou powerlifters que precisam atingir superávit alto sem desconforto gástrico.',
    scope: 'semanal',
    macroSplitLabel: '24% Prot · 52% Carb · 24% Gord',
    baseWeightKg: 85,
    baseCalories: 3350,
    version: 1,
    generalNotes:
      'Use preparações práticas de alta densidade calórica. Divida bem a hidratação fora dos momentos imediatos das grandes refeições.',
    weeklyMeals: repeatSingleDayForWeek([
      {
        period: 'cafe',
        title: 'Café da Manhã · Bulking',
        time: '07:30',
        foods: [
          { foodId: 'pao_frances', quantity: 2, unitIndex: 0 },
          { foodId: 'ovo_inteiro_cozido', quantity: 3, unitIndex: 0 },
          { foodId: 'queijo_mussarela', quantity: 2, unitIndex: 0 },
          { foodId: 'banana_prata', quantity: 2, unitIndex: 0 },
          { foodId: 'mel_abelha', quantity: 15, unitIndex: 0 },
        ],
      },
      {
        period: 'extra',
        title: 'Colação / Shake Calórico',
        time: '10:00',
        foods: [
          { foodId: 'aveia_flocos', quantity: 50, unitIndex: 0 },
          { foodId: 'leite_integral', quantity: 250, unitIndex: 0 },
          { foodId: 'pasta_amendoim', quantity: 25, unitIndex: 0 },
          { foodId: 'whey_protein_concentrado', quantity: 1, unitIndex: 0 },
        ],
      },
      {
        period: 'almoco',
        title: 'Almoço · Alta Energia',
        time: '12:30',
        foods: [
          { foodId: 'alcatra_grelhada', quantity: 170, unitIndex: 0 },
          { foodId: 'arroz_branco_cozido', quantity: 280, unitIndex: 0 },
          { foodId: 'feijao_carioca_cozido', quantity: 120, unitIndex: 0 },
          { foodId: 'mandioca_cozida', quantity: 120, unitIndex: 0 },
          { foodId: 'azeite_oliva', quantity: 1, unitIndex: 1 },
        ],
      },
      {
        period: 'lanches',
        title: 'Pré-Treino Reforçado',
        time: '16:30',
        foods: [
          { foodId: 'tapioca_goma', quantity: 90, unitIndex: 0 },
          { foodId: 'frango_peito_grelhado', quantity: 120, unitIndex: 0 },
          { foodId: 'suco_laranja_natural', quantity: 250, unitIndex: 0 },
        ],
      },
      {
        period: 'jantar',
        title: 'Jantar · Recuperação Noturna',
        time: '20:30',
        foods: [
          { foodId: 'frango_peito_grelhado', quantity: 170, unitIndex: 0 },
          { foodId: 'macarrao_cozido', quantity: 300, unitIndex: 0 },
          { foodId: 'azeite_oliva', quantity: 1, unitIndex: 1 },
          { foodId: 'cenoura_cozida', quantity: 80, unitIndex: 0 },
        ],
      },
    ]),
  },
  {
    id: 'modelo_cetogenica',
    title: 'Dieta Cetogênica Clássica (Keto · <25g Carbo)',
    category: 'cetogenica',
    badge: 'Cetogênica',
    objectiveSummary: '~1.950 kcal/dia · ~70% Gordura · ~25% Proteína · <5% Carbo',
    description:
      'Protocolo cetogênico estruturado com proteínas moderadas, gorduras de qualidade (azeite, abacate, oleaginosas, queijos, ovos) e vegetais de baixíssimo amido.',
    scope: 'semanal',
    macroSplitLabel: '25% Prot · 5% Carb · 70% Gord',
    baseWeightKg: 76,
    baseCalories: 1950,
    restrictionTags: ['sem_gluten'],
    version: 1,
    generalNotes:
      'Atenção rigorosa a eletrólitos (sódio/sal na comida, magnésio e potássio de folhas verdes) nas primeiras 2 semanas de ceto-adaptação. Zero açúcar, grãos ou farinhas.',
    weeklyMeals: repeatSingleDayForWeek([
      {
        period: 'cafe',
        title: 'Café da Manhã · Cetogênico',
        time: '08:00',
        notes: 'Sem pães ou frutas ricas em frutose.',
        foods: [
          { foodId: 'ovo_inteiro_cozido', quantity: 3, unitIndex: 0 },
          { foodId: 'bacon_frito_taco', quantity: 30, unitIndex: 0 },
          { foodId: 'queijo_parmesao', quantity: 20, unitIndex: 0 },
          { foodId: 'cafe_preto_sem_acucar', quantity: 1, unitIndex: 2 },
          { foodId: 'oleo_coco', quantity: 1, unitIndex: 2 },
        ],
        options: [
          {
            label: 'Opção 2 · Creme de Abacate Keto + Ovos',
            foods: [
              { foodId: 'abacate', quantity: 120, unitIndex: 0 },
              { foodId: 'ovo_inteiro_cozido', quantity: 3, unitIndex: 0 },
              { foodId: 'queijo_coalho', quantity: 45, unitIndex: 0 },
              { foodId: 'semente_chia', quantity: 12, unitIndex: 0 },
            ],
          },
        ],
      },
      {
        period: 'almoco',
        title: 'Almoço · Keto Proteína & Gorduras',
        time: '12:30',
        foods: [
          { foodId: 'alcatra_grelhada', quantity: 160, unitIndex: 0 },
          { foodId: 'espinafre_refogado', quantity: 100, unitIndex: 0 },
          { foodId: 'couve_flor_cozida', quantity: 120, unitIndex: 0 },
          { foodId: 'azeite_oliva', quantity: 1.5, unitIndex: 1 },
          { foodId: 'queijo_mussarela', quantity: 1, unitIndex: 0 },
        ],
        options: [
          {
            label: 'Opção 2 · Sobrecoxa Assada + Salada c/ Azeite',
            foods: [
              { foodId: 'coxa_frango_sem_pele', quantity: 170, unitIndex: 0 },
              { foodId: 'alface_americana', quantity: 80, unitIndex: 0 },
              { foodId: 'pepino_cru', quantity: 80, unitIndex: 0 },
              { foodId: 'azeite_oliva', quantity: 1.5, unitIndex: 1 },
            ],
          },
        ],
      },
      {
        period: 'lanches',
        title: 'Lanche da Tarde · Keto Snack',
        time: '16:30',
        foods: [
          { foodId: 'abacate', quantity: 100, unitIndex: 0 },
          { foodId: 'nozes_cruas', quantity: 25, unitIndex: 0 },
          { foodId: 'castanha_para', quantity: 3, unitIndex: 0 },
        ],
      },
      {
        period: 'jantar',
        title: 'Jantar · Salmão / Sardinha Keto',
        time: '20:30',
        foods: [
          { foodId: 'salmao_grelhado', quantity: 160, unitIndex: 0 },
          { foodId: 'brocolis_cozido', quantity: 120, unitIndex: 0 },
          { foodId: 'azeite_oliva', quantity: 1, unitIndex: 1 },
        ],
      },
    ]),
  },
  {
    id: 'modelo_ciclo_2x1',
    title: 'Ciclo de Carboidratos 2×1 (2 Low Carb · 1 High Carb)',
    category: 'ciclo_carbo',
    badge: 'Ciclo 2×1',
    objectiveSummary: '2 dias Low Carb + 1 dia High Carb (Refeed) repetido na semana',
    description:
      'Alterna 2 dias de carboidrato baixo/moderado para oxidação lipídica com 1 dia de High Carb (quarta e sábado) para reabastecer glicogênio e sustentar treinos pesados.',
    scope: 'semanal',
    macroSplitLabel: 'Low (~1.750 kcal) / High (~2.700 kcal)',
    baseWeightKg: 76,
    generalNotes:
      'Nos dias HIGH CARB (Qua e Sáb) coincidir com treinos de maior volume (pernas/costas) e reduzir gorduras adicionadas. Nos dias LOW CARB manter boa ingestão de fibras e água.',
    weeklyMeals: {
      seg: instantiateDaySlots(CARB_CYCLE_LOW_DAY),
      ter: instantiateDaySlots(CARB_CYCLE_LOW_DAY),
      qua: instantiateDaySlots(CARB_CYCLE_HIGH_DAY),
      qui: instantiateDaySlots(CARB_CYCLE_LOW_DAY),
      sex: instantiateDaySlots(CARB_CYCLE_LOW_DAY),
      sab: instantiateDaySlots(CARB_CYCLE_HIGH_DAY),
      dom: instantiateDaySlots(CARB_CYCLE_MODERATE_DAY),
    },
    dayNotes: {
      seg: 'Ciclo 2×1 · Dia 1 LOW CARB (Foco em déficit e sensibilidade à insulina)',
      ter: 'Ciclo 2×1 · Dia 2 LOW CARB (Segundo dia baixo em carboidratos)',
      qua: 'Ciclo 2×1 · Dia HIGH CARB / REFEED (Priorizar treino pesado; reduzir gorduras)',
      qui: 'Ciclo 2×1 · Dia 1 LOW CARB (Retorno ao controle de carboidratos)',
      sex: 'Ciclo 2×1 · Dia 2 LOW CARB (Pré-refeed de sábado)',
      sab: 'Ciclo 2×1 · Dia HIGH CARB / REFEED (Recarga de glicogênio no fim de semana)',
      dom: 'Ciclo 2×1 · Dia MODERADO (Transição e recuperação)',
    },
  },
  {
    id: 'modelo_ciclo_3x1',
    title: 'Ciclo de Carboidratos 3×1 (3 Low Carb · 1 High Carb)',
    category: 'ciclo_carbo',
    badge: 'Ciclo 3×1',
    objectiveSummary: '3 dias Low Carb + 1 dia High Carb · Foco Cutting Avançado',
    description:
      'Estratégia agressiva e eficiente para perda de gordura: 3 dias consecutivos de Low Carb seguidos por 1 dia estratégico de High Carb para manter metabolismo ativo.',
    scope: 'semanal',
    macroSplitLabel: '3d Low (~1.750 kcal) + 1d High (~2.700 kcal)',
    baseWeightKg: 76,
    generalNotes:
      'Estrutura 3×1: Seg–Qua em Low Carb, Quinta-feira High Carb (dia do treino prioritário), Sex–Dom reiniciando o ciclo Low Carb (próximo High Carb cai na segunda da semana seguinte se desejar rotacionar).',
    weeklyMeals: {
      seg: instantiateDaySlots(CARB_CYCLE_LOW_DAY),
      ter: instantiateDaySlots(CARB_CYCLE_LOW_DAY),
      qua: instantiateDaySlots(CARB_CYCLE_LOW_DAY),
      qui: instantiateDaySlots(CARB_CYCLE_HIGH_DAY),
      sex: instantiateDaySlots(CARB_CYCLE_LOW_DAY),
      sab: instantiateDaySlots(CARB_CYCLE_LOW_DAY),
      dom: instantiateDaySlots(CARB_CYCLE_LOW_DAY),
    },
    dayNotes: {
      seg: 'Ciclo 3×1 · Dia 1 LOW CARB',
      ter: 'Ciclo 3×1 · Dia 2 LOW CARB',
      qua: 'Ciclo 3×1 · Dia 3 LOW CARB (Último dia de depleção antes do refeed)',
      qui: 'Ciclo 3×1 · Dia HIGH CARB / REFEED (Recarga estratégica de glicogênio)',
      sex: 'Ciclo 3×1 · Dia 1 LOW CARB (Novo bloco de 3 dias)',
      sab: 'Ciclo 3×1 · Dia 2 LOW CARB',
      dom: 'Ciclo 3×1 · Dia 3 LOW CARB',
    },
    baseCalories: 2050,
    restrictionTags: ['sem_lactose', 'sem_gluten'],
    version: 2,
  },
  {
    id: 'modelo_manutencao',
    title: 'Protocolo Manutenção · Recomposição & Performance (TACO)',
    category: 'manutencao',
    badge: 'Manutenção',
    objectiveSummary: '~2.200 kcal/dia · Normocalórica · 100% Sem Glúten e Sem Lactose',
    description:
      'Cardápio normocalórico brasileiro com alimentos integrais e naturais (TACO), ideal para manutenção de peso, saúde metabólica e consistência de treino.',
    scope: 'semanal',
    macroSplitLabel: '30% Prot · 43% Carb · 27% Gord',
    baseWeightKg: 76,
    baseCalories: 2200,
    restrictionTags: ['sem_lactose', 'sem_gluten'],
    version: 1,
    generalNotes:
      'Mantenha o padrão nos horários principais e ajuste apenas +/- 10% nas porções de arroz ou mandioca caso o peso médio semanal oscile mais de 0,4 kg.',
    weeklyMeals: repeatSingleDayForWeek([
      {
        period: 'cafe',
        title: 'Café da Manhã · Regional Sem Glúten',
        time: '07:30',
        substitutions: '60g goma de tapioca = 160g cuscuz cozido ou 200g batata-doce',
        foods: [
          { foodId: 'tapioca_goma', quantity: 60, unitIndex: 0 },
          { foodId: 'ovo_inteiro_cozido', quantity: 3, unitIndex: 0 },
          { foodId: 'mamao_papaya', quantity: 160, unitIndex: 0 },
          { foodId: 'semente_chia', quantity: 10, unitIndex: 0 },
          { foodId: 'cafe_preto_sem_acucar', quantity: 1, unitIndex: 2 },
        ],
        options: [
          {
            label: 'Opção 2 · Cuscuz c/ Ovos & Abacate',
            foods: [
              { foodId: 'cuscuz_milho', quantity: 160, unitIndex: 0 },
              { foodId: 'ovo_inteiro_cozido', quantity: 3, unitIndex: 0 },
              { foodId: 'abacate', quantity: 60, unitIndex: 0 },
            ],
          },
        ],
      },
      {
        period: 'almoco',
        title: 'Almoço · Manutenção Brasileira TACO',
        time: '12:30',
        substitutions: '150g frango = 140g patinho moído ou 170g tilápia',
        foods: [
          { foodId: 'frango_peito_grelhado', quantity: 150, unitIndex: 0 },
          { foodId: 'arroz_parboilizado_cozido', quantity: 180, unitIndex: 0 },
          { foodId: 'feijao_carioca_cozido', quantity: 110, unitIndex: 0 },
          { foodId: 'brocolis_cozido', quantity: 100, unitIndex: 0 },
          { foodId: 'tomate_cru', quantity: 100, unitIndex: 0 },
          { foodId: 'azeite_oliva', quantity: 1, unitIndex: 1 },
        ],
      },
      {
        period: 'lanches',
        title: 'Lanche da Tarde · Fruta + Castanhas + Proteína',
        time: '16:30',
        foods: [
          { foodId: 'banana_prata', quantity: 2, unitIndex: 0 },
          { foodId: 'pasta_amendoim', quantity: 20, unitIndex: 0 },
          { foodId: 'albumina_po', quantity: 30, unitIndex: 2 },
        ],
      },
      {
        period: 'jantar',
        title: 'Jantar · Peixe ou Carne Magra c/ Raízes',
        time: '20:30',
        substitutions: '200g batata-doce = 140g mandioca cozida ou 160g arroz cozido',
        foods: [
          { foodId: 'tilapia_grelhada', quantity: 170, unitIndex: 0 },
          { foodId: 'batata_doce_cozida', quantity: 200, unitIndex: 0 },
          { foodId: 'abobrinha_cozida', quantity: 120, unitIndex: 0 },
          { foodId: 'azeite_oliva', quantity: 1, unitIndex: 2 },
        ],
      },
    ]),
  },
  {
    id: 'modelo_vegetariano_hipertrofia',
    title: 'Protocolo Vegetariano Equilibrado (Ovolactovegetariano)',
    category: 'hipertrofia',
    badge: 'Vegetariano',
    objectiveSummary: '~2.150 kcal/dia · Proteínas vegetais + Ovos + Laticínios',
    description:
      'Combinação estratégica de leguminosas (feijão, lentilha, grão-de-bico), tofu, ovos, aveia e laticínios para atingir 140g+ de proteína sem carnes.',
    scope: 'semanal',
    macroSplitLabel: '26% Prot · 46% Carb · 28% Gord',
    baseWeightKg: 72,
    baseCalories: 2150,
    restrictionTags: ['vegetariano'],
    version: 1,
    generalNotes:
      'Combine cereais e leguminosas no almoço e jantar para perfil completo de aminoácidos essenciais e ótima absorção de ferro com vitamina C.',
    weeklyMeals: repeatSingleDayForWeek([
      {
        period: 'cafe',
        title: 'Café da Manhã · Ovos, Aveia & Fruta',
        time: '07:30',
        foods: [
          { foodId: 'ovo_inteiro_cozido', quantity: 3, unitIndex: 0 },
          { foodId: 'aveia_flocos', quantity: 45, unitIndex: 0 },
          { foodId: 'banana_prata', quantity: 1, unitIndex: 0 },
          { foodId: 'iogurte_grego_natural', quantity: 100, unitIndex: 0 },
        ],
      },
      {
        period: 'almoco',
        title: 'Almoço · Grão-de-Bico, Arroz Integral & Tofu',
        time: '12:30',
        substitutions: '120g tofu = 3 ovos inteiros ou 100g lentilha + 60g queijo minas',
        foods: [
          { foodId: 'tofu_firme', quantity: 120, unitIndex: 0 },
          { foodId: 'grao_de_bico_cozido', quantity: 130, unitIndex: 0 },
          { foodId: 'arroz_integral_cozido', quantity: 160, unitIndex: 0 },
          { foodId: 'brocolis_cozido', quantity: 110, unitIndex: 0 },
          { foodId: 'azeite_oliva', quantity: 1, unitIndex: 1 },
        ],
      },
      {
        period: 'lanches',
        title: 'Lanche · Shake Proteico c/ Chia & Morango',
        time: '16:30',
        foods: [
          { foodId: 'whey_protein_concentrado', quantity: 1, unitIndex: 0 },
          { foodId: 'iogurte_natural_desnatado', quantity: 170, unitIndex: 0 },
          { foodId: 'morango', quantity: 120, unitIndex: 0 },
          { foodId: 'semente_chia', quantity: 12, unitIndex: 0 },
        ],
      },
      {
        period: 'jantar',
        title: 'Jantar · Lentilha, Batata-Doce & Ovos/Queijo',
        time: '20:30',
        foods: [
          { foodId: 'lentilha_cozida', quantity: 150, unitIndex: 0 },
          { foodId: 'ovo_inteiro_cozido', quantity: 2, unitIndex: 0 },
          { foodId: 'cottage', quantity: 60, unitIndex: 0 },
          { foodId: 'batata_doce_cozida', quantity: 160, unitIndex: 0 },
          { foodId: 'espinafre_refogado', quantity: 90, unitIndex: 0 },
        ],
      },
    ]),
  },
];

// --- Preferências de Lembrete (Água e Suplementação integrados com Push) ---

export const createDefaultWaterReminders = (): WaterReminderSlot[] => [
  { id: 'water_0900', time: '09:00', amountMl: 350, enabled: true },
  { id: 'water_1130', time: '11:30', amountMl: 350, enabled: true },
  { id: 'water_1400', time: '14:00', amountMl: 350, enabled: true },
  { id: 'water_1630', time: '16:30', amountMl: 350, enabled: true },
  { id: 'water_1930', time: '19:30', amountMl: 350, enabled: true },
];

export const createDefaultSupplementReminders = (): SupplementReminderSlot[] => [
  {
    id: 'supp_creatina',
    name: 'Creatina Monohidratada',
    dosage: '5g',
    time: '12:45',
    enabled: true,
  },
  {
    id: 'supp_omega3',
    name: 'Ômega-3 + Multivitamínico',
    dosage: '1 dose',
    time: '08:00',
    enabled: true,
  },
  {
    id: 'supp_pretreino',
    name: 'Pré-treino / Beta-alanina',
    dosage: '1 scoop',
    time: '17:30',
    enabled: false,
  },
];

export const generateHydrationIntervalSlots = (
  startTime: string,
  endTime: string,
  intervalMinutes: number,
  doseMl: number
): WaterReminderSlot[] => {
  if (!isValidHHmm(startTime) || !isValidHHmm(endTime)) {
    return createDefaultWaterReminders();
  }
  const [sh, sm] = startTime.split(':').map(Number);
  const [eh, em] = endTime.split(':').map(Number);
  const startMin = sh * 60 + sm;
  const endMin = eh * 60 + em;
  const step = Math.max(30, Math.min(360, Math.round(Number(intervalMinutes) || 120)));
  const clampedDose = Math.max(50, Math.min(1500, Math.round(Number(doseMl) || 350)));

  if (endMin < startMin) {
    return createDefaultWaterReminders();
  }

  const slots: WaterReminderSlot[] = [];
  for (let m = startMin; m <= endMin && slots.length < 16; m += step) {
    const hh = String(Math.floor(m / 60)).padStart(2, '0');
    const mm = String(m % 60).padStart(2, '0');
    slots.push({
      id: `water_${hh}${mm}`,
      time: `${hh}:${mm}`,
      amountMl: clampedDose,
      enabled: true,
    });
  }
  return slots.length > 0 ? slots : createDefaultWaterReminders();
};

export const getStudentWaterReminderSettings = (
  student: Student
): StudentHydrationReminderSettings => {
  const saved = student.notificationPreferences?.waterReminders;
  const rawList =
    saved?.reminders && saved.reminders.length > 0
      ? saved.reminders
      : createDefaultWaterReminders();

  return {
    enabled: Boolean(saved?.enabled),
    defaultDoseMl: Math.max(50, Math.min(1500, Math.round(Number(saved?.defaultDoseMl) || 350))),
    onlyIfBelowTarget: Boolean(saved?.onlyIfBelowTarget),
    reminders: rawList
      .map((slot) => ({
        id: slot.id || `water_${uid()}`,
        time: isValidHHmm(slot.time || '') ? slot.time.trim() : '10:00',
        amountMl: Math.max(50, Math.min(1500, Math.round(Number(slot.amountMl) || 350))),
        enabled: slot.enabled !== false,
      }))
      .sort((a, b) => a.time.localeCompare(b.time)),
    updatedAt: saved?.updatedAt,
  };
};

export const getStudentSupplementReminderSettings = (
  student: Student
): StudentSupplementReminderSettings => {
  const saved = student.notificationPreferences?.supplementReminders;
  const rawList =
    saved?.reminders && saved.reminders.length > 0
      ? saved.reminders
      : createDefaultSupplementReminders();

  return {
    enabled: Boolean(saved?.enabled),
    reminders: rawList
      .map((slot) => ({
        id: slot.id || `supp_${uid()}`,
        name: (slot.name || 'Suplemento').trim(),
        dosage: slot.dosage?.trim() || '',
        notes: slot.notes?.trim() || '',
        time: isValidHHmm(slot.time || '') ? slot.time.trim() : '12:00',
        enabled: slot.enabled !== false,
      }))
      .sort((a, b) => a.time.localeCompare(b.time)),
    updatedAt: saved?.updatedAt,
  };
};

export const buildWaterReminderNotificationPayload = (
  student: Student,
  slot: WaterReminderSlot,
  dateISO: string = getLocalDateISO()
): { title: string; body: string; tag: string } => {
  const consumedMl = Number(student.waterLogs?.[dateISO] || 0);
  const targetMl = Number(student.waterTargetMl || 3000);
  const doseMl = Number(slot.amountMl || 350);
  const remainingMl = Math.max(0, targetMl - consumedMl);

  const title = `Hora de Beber Água (${slot.time})`;
  const body =
    remainingMl > 0
      ? `Beba +${doseMl}ml agora. Hoje: ${consumedMl}ml / ${targetMl}ml (restam ${remainingMl}ml).`
      : `Meta diária de ${targetMl}ml já atingida! Mantenha sua hidratação em dia (+${doseMl}ml).`;

  return {
    title,
    body,
    tag: `water-reminder-${student.id}-${dateISO}-${slot.id}`,
  };
};

export const buildSupplementReminderNotificationPayload = (
  student: Student,
  slot: SupplementReminderSlot,
  dateISO: string = getLocalDateISO()
): { title: string; body: string; tag: string } => {
  const dosagePart = slot.dosage?.trim() ? ` (${slot.dosage.trim()})` : '';
  const notesPart = slot.notes?.trim() ? ` · ${slot.notes.trim()}` : '';
  return {
    title: `Suplementação: ${slot.name}${dosagePart}`,
    body: `Lembrete programado para ${slot.time}${notesPart}. Mantenha a constância na sua suplementação diária.`,
    tag: `supplement-reminder-${student.id}-${dateISO}-${slot.id}`,
  };
};

export interface MacroDailyObjectiveBreakdown {
  proteinG: number;
  carbsG: number;
  fatG: number;
  proteinKcal: number;
  carbsKcal: number;
  fatKcal: number;
  calories: number;
  proteinPct: number;
  carbsPct: number;
  fatPct: number;
  proteinPerKg: number | null;
  carbsPerKg: number | null;
  fatPerKg: number | null;
  suggestedFiberG: number;
  suggestedWaterMl: number;
}

export const calculateMacroDailyObjective = (
  proteinG: number,
  carbsG: number,
  fatG: number,
  bwKg?: number | null
): MacroDailyObjectiveBreakdown => {
  const p = Math.max(0, Math.round(Number(proteinG) || 0));
  const c = Math.max(0, Math.round(Number(carbsG) || 0));
  const f = Math.max(0, Math.round(Number(fatG) || 0));

  const proteinKcal = p * 4;
  const carbsKcal = c * 4;
  const fatKcal = f * 9;
  const calories = proteinKcal + carbsKcal + fatKcal;

  let proteinPct = 0;
  let carbsPct = 0;
  let fatPct = 0;
  if (calories > 0) {
    proteinPct = Math.round((proteinKcal / calories) * 100);
    carbsPct = Math.round((carbsKcal / calories) * 100);
    fatPct = Math.max(0, 100 - proteinPct - carbsPct);
  }

  const validBw = bwKg && Number.isFinite(bwKg) && bwKg > 0 ? bwKg : null;

  return {
    proteinG: p,
    carbsG: c,
    fatG: f,
    proteinKcal,
    carbsKcal,
    fatKcal,
    calories,
    proteinPct,
    carbsPct,
    fatPct,
    proteinPerKg: validBw ? round1(p / validBw) : null,
    carbsPerKg: validBw ? round1(c / validBw) : null,
    fatPerKg: validBw ? round1(f / validBw) : null,
    suggestedFiberG: calories > 0 ? suggestDefaultFiberGoal(calories) : 25,
    suggestedWaterMl: validBw ? Math.round((validBw * 35) / 50) * 50 : 2500,
  };
};

export interface MacroBarMetric {
  consumed: number;
  target: number;
  remaining: number;
  excess: number;
  rawPct: number;
  barPct: number;
}

export interface StudentMacroProgressSummary {
  dateISO: string;
  hasGoal: boolean;
  caloriesTarget: number;
  calories: MacroBarMetric;
  protein: MacroBarMetric;
  carbs: MacroBarMetric;
  fat: MacroBarMetric;
  fiber: MacroBarMetric;
  mealsLoggedCount: number;
  status: 'no_goal' | 'sem_registro' | 'em_progresso' | 'meta_atingida' | 'acima';
  statusLabel: string;
}

const buildMetric = (consumed: number, target: number, isInteger: boolean): MacroBarMetric => {
  const safeConsumed = Math.max(0, Number(consumed) || 0);
  const safeTarget = Math.max(0, Number(target) || 0);
  const diff = safeTarget - safeConsumed;
  const formatNum = (val: number) => (isInteger ? Math.round(val) : round1(val));
  const rawPct = safeTarget > 0 ? Math.round((safeConsumed / safeTarget) * 100) : 0;

  return {
    consumed: formatNum(safeConsumed),
    target: formatNum(safeTarget),
    remaining: diff > 0 ? formatNum(diff) : 0,
    excess: diff < 0 ? formatNum(Math.abs(diff)) : 0,
    rawPct,
    barPct: Math.min(100, Math.max(0, rawPct)),
  };
};

export const computeStudentMacroProgress = (
  student: Student,
  dateISO: string = getLocalDateISO()
): StudentMacroProgressSummary => {
  const day = summarizeDayMeals(student.mealLogs, dateISO);
  const goal = student.macroGoal;
  const nonEmptyMeals = day.meals.filter((m) => (m.items || []).length > 0).length;

  const autoCalories = goal
    ? calculateMacroDailyObjective(goal.proteinG, goal.carbsG, goal.fatG).calories
    : 0;
  const caloriesTarget = goal
    ? goal.calories > 0
      ? Math.round(goal.calories)
      : autoCalories
    : 0;
  const hasGoal = Boolean(
    goal && (caloriesTarget > 0 || goal.proteinG > 0 || goal.carbsG > 0 || goal.fatG > 0)
  );

  const fiberTarget = goal ? goal.fiberG ?? suggestDefaultFiberGoal(caloriesTarget) : 0;

  const calories = buildMetric(day.totals.kcal, caloriesTarget, true);
  const protein = buildMetric(day.totals.protein, goal?.proteinG || 0, false);
  const carbs = buildMetric(day.totals.carbs, goal?.carbsG || 0, false);
  const fat = buildMetric(day.totals.fat, goal?.fatG || 0, false);
  const fiber = buildMetric(day.totals.fiber, fiberTarget, false);

  let status: StudentMacroProgressSummary['status'] = 'no_goal';
  let statusLabel = 'Meta não definida';

  if (hasGoal) {
    if (day.totals.itemsCount === 0 && day.totals.kcal === 0) {
      status = 'sem_registro';
      statusLabel = 'Aguardando refeições de hoje';
    } else if (calories.rawPct > 110) {
      status = 'acima';
      statusLabel = 'Acima do objetivo diário';
    } else if (calories.rawPct >= 85) {
      status = 'meta_atingida';
      statusLabel = 'Objetivo diário atingido';
    } else {
      status = 'em_progresso';
      statusLabel = 'Em andamento';
    }
  }

  return {
    dateISO,
    hasGoal,
    caloriesTarget,
    calories,
    protein,
    carbs,
    fat,
    fiber,
    mealsLoggedCount: nonEmptyMeals,
    status,
    statusLabel,
  };
};

export const registerPushNotificationServiceWorker = async (): Promise<boolean> => {
  if (typeof window === 'undefined' || !('navigator' in window) || !('serviceWorker' in navigator)) {
    return false;
  }
  try {
    const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    if (registration) {
      if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
        const perm = await Notification.requestPermission();
        return perm === 'granted';
      }
      return Notification.permission === 'granted';
    }
  } catch {
    // Fallback if /sw.js registration fails or in restricted iframe environments
  }
  if (typeof Notification !== 'undefined') {
    if (Notification.permission === 'default') {
      const perm = await Notification.requestPermission();
      return perm === 'granted';
    }
    return Notification.permission === 'granted';
  }
  return false;
};

