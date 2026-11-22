import { TacoRawRow } from './tacoSchema';

const SL_LG: ['sem_lactose', 'sem_gluten'] = ['sem_lactose', 'sem_gluten'];
const VEG_SL_LG: ['sem_lactose', 'sem_gluten', 'vegetariano'] = ['sem_lactose', 'sem_gluten', 'vegetariano'];
const VEG_LG: ['sem_gluten', 'vegetariano'] = ['sem_gluten', 'vegetariano'];
const VEG_SL: ['sem_lactose', 'vegetariano'] = ['sem_lactose', 'vegetariano'];

const U_ML: [string, number][] = [['ml', 1], ['copo americano (200ml)', 200], ['xícara (240ml)', 240]];
const U_QUEIJO: [string, number][] = [['g', 1], ['fatia média (30g)', 30], ['porção (50g)', 50]];
const U_SCOOP: [string, number][] = [['g', 1], ['dosador/scoop (30g)', 30], ['1/2 scoop (15g)', 15]];

export const TACO_ROWS_PART_3: TacoRawRow[] = [
  // LATICÍNIOS
  ['taco_leite_desnatado', 'T211', 'Leite de vaca desnatado UHT', 'Laticínios', 35, 3.4, 5.0, 0.1, 0.0, 125, 0.1, 52, 166, 1, 12, VEG_LG, U_ML],
  ['taco_leite_semidesnatado', 'T212', 'Leite de vaca semidesnatado', 'Laticínios', 47, 3.3, 4.9, 1.5, 0.0, 120, 0.1, 49, 158, 1, 11, VEG_LG, U_ML],
  ['taco_leite_integral', 'T213', 'Leite de vaca integral', 'Laticínios', 61, 3.2, 4.8, 3.3, 0.0, 123, 0.1, 45, 150, 1, 11, VEG_LG, U_ML],
  ['taco_leite_sem_lactose', 'T214', 'Leite desnatado zero lactose', 'Laticínios', 35, 3.3, 5.0, 0.2, 0.0, 125, 0.1, 52, 162, 1, 12, VEG_SL_LG, U_ML],
  ['taco_iogurte_natural_desn', 'T215', 'Iogurte natural desnatado (2 ingredientes)', 'Laticínios', 41, 3.8, 5.8, 0.3, 0.0, 157, 0.1, 52, 198, 1, 14, VEG_LG, [['g', 1], ['pote (170g)', 170], ['porção (100g)', 100]]],
  ['taco_iogurte_natural_int', 'T216', 'Iogurte natural integral', 'Laticínios', 63, 4.1, 5.2, 3.0, 0.0, 143, 0.1, 46, 185, 1, 13, VEG_LG, [['g', 1], ['pote (170g)', 170]]],
  ['taco_iogurte_grego_zero', 'T217', 'Iogurte grego natural desnatado proteico', 'Laticínios', 59, 10.0, 3.6, 0.4, 0.0, 110, 0.1, 36, 141, 0, 11, VEG_LG, [['g', 1], ['pote (150g)', 150]]],
  ['taco_coalhada_seca', 'T218', 'Coalhada seca (labneh)', 'Laticínios', 122, 7.6, 4.5, 8.2, 0.0, 180, 0.1, 310, 165, 0, 14, VEG_LG, [['g', 1], ['colher de sopa (30g)', 30]]],
  ['taco_queijo_minas_frescal', 'T219', 'Queijo minas frescal', 'Laticínios', 264, 17.4, 3.2, 20.2, 0.0, 579, 0.2, 31, 105, 0, 24, VEG_LG, U_QUEIJO],
  ['taco_queijo_minas_light', 'T220', 'Queijo minas frescal light', 'Laticínios', 175, 18.2, 2.8, 10.2, 0.0, 560, 0.2, 190, 110, 0, 22, VEG_LG, U_QUEIJO],
  ['taco_queijo_cottage', 'T221', 'Queijo cottage lacfree/tradicional', 'Laticínios', 98, 11.1, 3.4, 4.3, 0.0, 83, 0.1, 364, 104, 0, 8, VEG_LG, [['g', 1], ['colher de sopa (25g)', 25], ['porção (80g)', 80]]],
  ['taco_ricota_fresca', 'T222', 'Queijo ricota fresca', 'Laticínios', 140, 12.6, 3.8, 8.1, 0.0, 253, 0.3, 283, 142, 0, 13, VEG_LG, U_QUEIJO],
  ['taco_queijo_mussarela', 'T223', 'Queijo mussarela fatiado', 'Laticínios', 330, 22.6, 3.0, 25.2, 0.0, 875, 0.3, 581, 79, 0, 25, VEG_LG, [['g', 1], ['fatia (20g)', 20]]],
  ['taco_queijo_prato', 'T224', 'Queijo prato fatiado', 'Laticínios', 360, 22.7, 1.9, 29.1, 0.0, 1023, 0.4, 580, 76, 0, 29, VEG_LG, [['g', 1], ['fatia (20g)', 20]]],
  ['taco_queijo_parmesao', 'T225', 'Queijo parmesão ralado', 'Laticínios', 453, 35.6, 1.7, 33.5, 0.0, 992, 0.8, 1590, 98, 0, 44, VEG_LG, [['g', 1], ['colher de sopa (10g)', 10]]],
  ['taco_requeijao_light', 'T226', 'Requeijão cremoso light', 'Laticínios', 180, 10.5, 3.5, 13.5, 0.0, 220, 0.1, 485, 120, 0, 11, VEG_LG, [['g', 1], ['colher de sopa (25g)', 25]]],
  ['taco_requeijao_trad', 'T227', 'Requeijão cremoso tradicional', 'Laticínios', 257, 9.6, 2.4, 23.4, 0.0, 259, 0.1, 558, 112, 0, 12, VEG_LG, [['g', 1], ['colher de sopa (25g)', 25]]],
  ['taco_cream_cheese_light', 'T228', 'Cream cheese light', 'Laticínios', 195, 7.8, 4.1, 16.2, 0.0, 120, 0.2, 340, 140, 0, 9, VEG_LG, [['g', 1], ['colher de sopa (25g)', 25]]],
  ['taco_kefir_leite', 'T229', 'Kefir de leite natural', 'Laticínios', 52, 3.6, 4.6, 2.0, 0.0, 128, 0.1, 46, 160, 0, 12, VEG_LG, U_ML],
  ['taco_leite_po_desn', 'T230', 'Leite em pó desnatado', 'Laticínios', 358, 35.1, 52.0, 0.8, 0.0, 1257, 0.3, 535, 1794, 7, 110, VEG_LG, [['g', 1], ['colher de sopa (15g)', 15]]],

  // SUPLEMENTOS
  ['taco_whey_concentrado', 'T231', 'Whey Protein Concentrado (80%)', 'Suplementos', 400, 78.0, 8.5, 6.0, 0.0, 420, 0.8, 190, 490, 0, 55, VEG_LG, U_SCOOP, 'Diluir em 200 ml de água gelada ou misturar em mingau/iogurte.'],
  ['taco_whey_isolado', 'T232', 'Whey Protein Isolado (Zero Lactose)', 'Suplementos', 372, 88.0, 2.0, 1.0, 0.0, 390, 0.5, 170, 450, 0, 45, VEG_SL_LG, U_SCOOP],
  ['taco_whey_hidrolisado', 'T233', 'Whey Protein Hidrolisado', 'Suplementos', 376, 89.0, 1.8, 1.2, 0.0, 380, 0.5, 160, 440, 0, 44, VEG_SL_LG, U_SCOOP],
  ['taco_caseina_micelar', 'T234', 'Caseína Micelar', 'Suplementos', 368, 80.0, 4.0, 2.0, 0.0, 1200, 0.8, 140, 360, 0, 38, VEG_LG, U_SCOOP],
  ['taco_albumina', 'T235', 'Albumina em pó pura (clara desidratada)', 'Suplementos', 376, 80.0, 6.5, 0.5, 0.0, 62, 0.4, 1180, 1100, 0, 72, VEG_SL_LG, U_SCOOP],
  ['taco_proteina_vegetal', 'T236', 'Proteína Vegana (Ervilha + Arroz)', 'Suplementos', 385, 76.0, 9.0, 5.0, 4.5, 95, 14.0, 580, 320, 0, 65, VEG_SL_LG, U_SCOOP],
  ['taco_beef_protein', 'T237', 'Beef Protein Isolado', 'Suplementos', 365, 86.0, 2.5, 1.2, 0.0, 28, 3.8, 320, 280, 0, 22, SL_LG, U_SCOOP],
  ['taco_creatina_mono', 'T238', 'Creatina Monohidratada Pura', 'Suplementos', 0, 0.0, 0.0, 0.0, 0.0, 0, 0.0, 0, 0, 0, 0, VEG_SL_LG, [['g', 1], ['scoop (5g)', 5]]],
  ['taco_maltodextrina', 'T239', 'Maltodextrina pura', 'Suplementos', 380, 0.0, 95.0, 0.0, 0.0, 2, 0.0, 15, 5, 0, 0, VEG_SL_LG, [['g', 1], ['colher de sopa (15g)', 15], ['scoop (30g)', 30]]],
  ['taco_palatinose', 'T240', 'Palatinose (Isomaltulose)', 'Suplementos', 384, 0.0, 96.0, 0.0, 0.0, 0, 0.0, 0, 0, 0, 0, VEG_SL_LG, [['g', 1], ['colher de sopa (15g)', 15], ['scoop (25g)', 25]]],
  ['taco_dextrose', 'T241', 'Dextrose em pó', 'Suplementos', 376, 0.0, 94.0, 0.0, 0.0, 0, 0.0, 5, 2, 0, 0, VEG_SL_LG, [['g', 1], ['scoop (30g)', 30]]],
  ['taco_waxy_maize', 'T242', 'Waxy Maize (amido de milho ceroso)', 'Suplementos', 368, 0.0, 92.0, 0.0, 0.0, 2, 0.0, 4, 3, 0, 0, VEG_SL_LG, U_SCOOP],
  ['taco_hipercalorico', 'T243', 'Hipercalórico Mass Gainer', 'Suplementos', 392, 22.0, 68.0, 3.5, 2.0, 180, 2.5, 220, 380, 0, 42, VEG_LG, [['g', 1], ['dose padrão (120g)', 120], ['meia dose (60g)', 60]]],
  ['taco_barra_proteica', 'T244', 'Barra de proteína média (45g)', 'Suplementos', 360, 33.3, 35.6, 9.8, 6.7, 140, 2.0, 260, 210, 0, 35, VEG_LG, [['g', 1], ['unidade (45g)', 45], ['unidade grande (60g)', 60]]],
  ['taco_beta_alanina', 'T245', 'Beta-Alanina pura', 'Suplementos', 0, 0.0, 0.0, 0.0, 0.0, 0, 0.0, 0, 0, 0, 0, VEG_SL_LG, [['g', 1], ['dose (3g)', 3]]],
  ['taco_glutamina', 'T246', 'L-Glutamina em pó', 'Suplementos', 400, 100.0, 0.0, 0.0, 0.0, 0, 0.0, 0, 0, 0, 0, VEG_SL_LG, [['g', 1], ['scoop (5g)', 5]]],

  // BEBIDAS & VEGETAIS/LEITES VEGETAIS
  ['taco_cafe_preto', 'T247', 'Café preto coado sem açúcar', 'Bebidas', 4, 0.3, 0.6, 0.0, 0.0, 3, 0.0, 2, 49, 0, 5, VEG_SL_LG, [['ml', 1], ['xícara café (50ml)', 50], ['caneca (200ml)', 200]]],
  ['taco_agua_coco', 'T248', 'Água de coco verde natural', 'Bebidas', 22, 0.0, 5.3, 0.0, 0.1, 19, 0.1, 20, 165, 2, 12, VEG_SL_LG, U_ML],
  ['taco_bebida_amendoas', 'T249', 'Bebida vegetal de amêndoas sem açúcar', 'Bebidas', 15, 0.6, 0.3, 1.2, 0.3, 120, 0.3, 62, 67, 0, 7, VEG_SL_LG, U_ML],
  ['taco_bebida_soja', 'T250', 'Bebida de soja natural sem açúcar', 'Bebidas', 33, 2.8, 1.8, 1.6, 0.4, 120, 0.6, 38, 118, 0, 15, VEG_SL_LG, U_ML],
  ['taco_bebida_aveia', 'T251', 'Bebida vegetal de aveia', 'Bebidas', 45, 1.0, 7.2, 1.3, 0.8, 120, 0.2, 40, 95, 0, 10, VEG_SL, U_ML],
  ['taco_suco_laranja', 'T252', 'Suco de laranja integral natural', 'Bebidas', 45, 0.7, 10.4, 0.2, 0.2, 11, 0.2, 1, 200, 50, 11, VEG_SL_LG, U_ML],
  ['taco_suco_uva_int', 'T253', 'Suco de uva tinto integral 100%', 'Bebidas', 61, 0.4, 15.2, 0.1, 0.2, 11, 0.3, 4, 104, 1, 10, VEG_SL_LG, U_ML],
  ['taco_cha_verde', 'T254', 'Chá verde infusão sem açúcar', 'Bebidas', 1, 0.0, 0.2, 0.0, 0.0, 0, 0.0, 1, 16, 0, 1, VEG_SL_LG, U_ML],
  ['taco_kombucha', 'T255', 'Kombucha natural baixa caloria', 'Bebidas', 14, 0.0, 3.2, 0.0, 0.0, 4, 0.1, 6, 35, 1, 3, VEG_SL_LG, U_ML],
];
