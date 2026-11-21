import {
  DietDayKey,
  DietPlanScope,
  DietWeekPlan,
  FoodItem,
  MealEntry,
  MealFoodItem,
  MealPeriod,
  MealReminderSlot,
  PrescribedMealOption,
  PrescribedMealSlot,
  PresetMealCategory,
  PresetMealTemplate,
  Student,
  StudentDietPlan,
  StudentMealNotificationSettings,
} from '../types';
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

// Base TACO / USDA com valores por 100g (ou 100ml) e fatores de medidas caseiras
export const FOOD_DATABASE: FoodItem[] = [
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
  };
};

export const findFoodById = (foodId: string): FoodItem | undefined =>
  FOOD_DATABASE.find((f) => f.id === foodId);

export const searchFoodsLocal = (
  query: string,
  category: string = 'all',
  page: number = 1,
  limit: number = 30
): { items: FoodItem[]; total: number; page: number; totalPages: number } => {
  const normalized = query
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const filtered = FOOD_DATABASE.filter((f) => {
    if (category !== 'all' && f.category !== category) return false;
    if (!normalized) return true;
    const target = f.name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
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




