import { DietaryRestrictionTag, FoodItem, FoodUnitOption, TacoMicronutrients } from '../types';

export type TacoCategory = FoodItem['category'];

/**
 * Compact TACO tuple format:
 * [id, tacoCode, name, category, kcal, protein, carbs, fat, fiber, caMg, feMg, naMg, kMg, vitCMg, mgMg, tags, units, prepTip?]
 */
export type TacoRawRow = [
  id: string,
  tacoCode: string,
  name: string,
  category: TacoCategory,
  kcal: number,
  protein: number,
  carbs: number,
  fat: number,
  fiber: number,
  caMg: number,
  feMg: number,
  naMg: number,
  kMg: number,
  vitCMg: number,
  mgMg: number,
  tags: DietaryRestrictionTag[],
  units: [string, number][],
  prepTip?: string
];

export function hydrateTacoRows(rows: TacoRawRow[]): FoodItem[] {
  return rows.map((row) => {
    const [
      id,
      tacoCode,
      name,
      category,
      kcal,
      protein,
      carbs,
      fat,
      fiber,
      calciumMg,
      ironMg,
      sodiumMg,
      potassiumMg,
      vitaminCMg,
      magnesiumMg,
      restrictionTags,
      rawUnits,
      prepTip,
    ] = row;

    const micronutrients: TacoMicronutrients = {
      calciumMg,
      ironMg,
      sodiumMg,
      potassiumMg,
      vitaminCMg,
      magnesiumMg,
    };

    const units: FoodUnitOption[] = rawUnits.map(([label, grams]) => ({ label, grams }));

    return {
      id,
      tacoCode,
      name,
      category,
      kcal,
      protein,
      carbs,
      fat,
      fiber,
      micronutrients,
      restrictionTags,
      prepTip,
      source: 'TACO',
      units,
    };
  });
}
