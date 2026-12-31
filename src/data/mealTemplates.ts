import type { MealSlot } from "../types/mark2";

export interface MealTemplate {
  id: string;
  name: string;
  slot: MealSlot | "main";
  note: string;
  ingredients: Array<{ foodId: string; grams: number }>;
  isExtendedOnly?: boolean;
}

/**
 * Verified meal templates built from the 26-item USDA FoodData Central catalog
 * (and optional extended Indian/Global plant staples). Every ingredient ID maps
 * directly to CORE_USDA_FOODS or EXTENDED_PLANT_STAPLES.
 */
export const MEAL_TEMPLATES: MealTemplate[] = [
  // Breakfast — allergen-safe vegan/plant options (no milk/egg/soy/nuts/peanuts/wheat)
  {
    id: "bf-banana-oats",
    name: "Banana oatmeal bowl",
    slot: "breakfast",
    note: "Cook oats with water without salt; top with sliced banana.",
    ingredients: [
      { foodId: "173905", grams: 260 },
      { foodId: "173944", grams: 120 },
      { foodId: "171688", grams: 100 },
    ],
  },
  {
    id: "bf-blueberry-oats",
    name: "Blueberry & strawberry oats",
    slot: "breakfast",
    note: "Warm cooked oats topped with mixed fresh berries.",
    ingredients: [
      { foodId: "173905", grams: 260 },
      { foodId: "171711", grams: 90 },
      { foodId: "167762", grams: 90 },
    ],
  },
  {
    id: "bf-savory-lentil-oats",
    name: "Savory lentil & spinach oats",
    slot: "breakfast",
    note: "Fold warm cooked lentils and spinach into unsalted oats with olive oil.",
    ingredients: [
      { foodId: "173905", grams: 220 },
      { foodId: "172421", grams: 130 },
      { foodId: "168463", grams: 90 },
      { foodId: "171413", grams: 8 },
    ],
  },
  {
    id: "bf-chickpea-avocado-quinoa",
    name: "Chickpea, avocado & quinoa breakfast bowl",
    slot: "breakfast",
    note: "Combine cooked chickpeas and quinoa with diced tomato and avocado.",
    ingredients: [
      { foodId: "173757", grams: 140 },
      { foodId: "168917", grams: 180 },
      { foodId: "171705", grams: 65 },
      { foodId: "170457", grams: 100 },
    ],
  },
  {
    id: "bf-blackbean-pepper-quinoa",
    name: "Black bean & bell pepper quinoa skillet",
    slot: "breakfast",
    note: "Serve warm black beans and quinoa with crisp red bell pepper and tomato.",
    ingredients: [
      { foodId: "173735", grams: 130 },
      { foodId: "168917", grams: 160 },
      { foodId: "170108", grams: 90 },
      { foodId: "170457", grams: 90 },
    ],
  },
  {
    id: "bf-avocado-wheat-toast",
    name: "Whole-wheat toast with avocado & tomato",
    slot: "breakfast",
    note: "Top toasted whole-wheat bread with mashed avocado and sliced tomato.",
    ingredients: [
      { foodId: "172688", grams: 70 },
      { foodId: "171705", grams: 75 },
      { foodId: "170457", grams: 100 },
      { foodId: "173757", grams: 80 },
    ],
  },
  // Breakfast — dairy / egg / soy / nut / peanut variants
  {
    id: "bf-oats-yogurt-almond",
    name: "Blueberry Greek yogurt oats with almonds",
    slot: "breakfast",
    note: "Top cooked oats with plain Greek yogurt, blueberries, and almonds.",
    ingredients: [
      { foodId: "173905", grams: 220 },
      { foodId: "170894", grams: 170 },
      { foodId: "171711", grams: 100 },
      { foodId: "170567", grams: 22 },
    ],
  },
  {
    id: "bf-banana-peanut-oats",
    name: "Banana peanut butter oats",
    slot: "breakfast",
    note: "Stir unsalted smooth peanut butter into warm oats with banana.",
    ingredients: [
      { foodId: "173905", grams: 260 },
      { foodId: "173944", grams: 120 },
      { foodId: "172470", grams: 28 },
    ],
  },
  {
    id: "bf-egg-avocado-toast",
    name: "Egg, avocado & whole-wheat toast",
    slot: "breakfast",
    note: "Serve hard-boiled egg with sliced avocado and tomato on toast.",
    ingredients: [
      { foodId: "173424", grams: 100 },
      { foodId: "172688", grams: 70 },
      { foodId: "171705", grams: 65 },
      { foodId: "170457", grams: 90 },
    ],
  },
  {
    id: "bf-tofu-tomato-toast",
    name: "Firm tofu & tomato toast",
    slot: "breakfast",
    note: "Cook firm tofu plain; serve on whole-wheat toast with tomato and olive oil.",
    ingredients: [
      { foodId: "172475", grams: 140 },
      { foodId: "172688", grams: 70 },
      { foodId: "170457", grams: 110 },
      { foodId: "171413", grams: 10 },
    ],
  },
  {
    id: "bf-yogurt-berry-bowl",
    name: "Greek yogurt, strawberries & oat bowl",
    slot: "breakfast",
    note: "Chilled plain Greek yogurt paired with cooked oats, strawberries, and almonds.",
    ingredients: [
      { foodId: "170894", grams: 220 },
      { foodId: "173905", grams: 180 },
      { foodId: "167762", grams: 120 },
      { foodId: "170567", grams: 20 },
    ],
  },
  // Extended breakfast templates
  {
    id: "bf-ext-besan-chilla",
    name: "Besan chilla with cucumber & guava",
    slot: "breakfast",
    note: "Savory chickpea flour crepe with crisp cucumber and fresh guava.",
    isExtendedOnly: true,
    ingredients: [
      { foodId: "ext-besan-chilla", grams: 160 },
      { foodId: "ext-cucumber", grams: 100 },
      { foodId: "170457", grams: 90 },
      { foodId: "ext-guava", grams: 110 },
    ],
  },
  {
    id: "bf-ext-poha-moong",
    name: "Light poha & moong dal bowl",
    slot: "breakfast",
    note: "Flattened rice combined with protein-rich moong dal, tomato, and flaxseeds.",
    isExtendedOnly: true,
    ingredients: [
      { foodId: "ext-poha", grams: 170 },
      { foodId: "ext-moong-dal", grams: 120 },
      { foodId: "170457", grams: 80 },
      { foodId: "ext-flaxseed", grams: 12 },
    ],
  },

  // Main meals (Lunch / Dinner) — Plant / Allergen-Free core
  {
    id: "mn-lentil-quinoa-veg",
    name: "Lentil & quinoa vegetable bowl",
    slot: "main",
    note: "Combine cooked lentils, quinoa, broccoli, and bell pepper with olive oil.",
    ingredients: [
      { foodId: "172421", grams: 150 },
      { foodId: "168917", grams: 170 },
      { foodId: "169967", grams: 120 },
      { foodId: "170108", grams: 90 },
      { foodId: "171413", grams: 10 },
    ],
  },
  {
    id: "mn-chickpea-rice-spinach",
    name: "Chickpea, brown rice & spinach bowl",
    slot: "main",
    note: "Season unsalted chickpeas, brown rice, spinach, and tomato with herbs/lemon.",
    ingredients: [
      { foodId: "173757", grams: 140 },
      { foodId: "169704", grams: 170 },
      { foodId: "168463", grams: 110 },
      { foodId: "170457", grams: 100 },
      { foodId: "171413", grams: 10 },
    ],
  },
  {
    id: "mn-blackbean-sweetpotato",
    name: "Black bean & sweet potato bowl",
    slot: "main",
    note: "Pair fiber-rich black beans with baked sweet potato, spinach, and tomato.",
    ingredients: [
      { foodId: "173735", grams: 150 },
      { foodId: "168483", grams: 180 },
      { foodId: "168463", grams: 100 },
      { foodId: "170457", grams: 100 },
      { foodId: "171413", grams: 10 },
    ],
  },
  {
    id: "mn-blackbean-quinoa-avocado",
    name: "Black bean, quinoa & avocado plate",
    slot: "main",
    note: "Balanced plant protein bowl with fresh bell pepper, tomato, and avocado.",
    ingredients: [
      { foodId: "173735", grams: 140 },
      { foodId: "168917", grams: 165 },
      { foodId: "170108", grams: 100 },
      { foodId: "170457", grams: 95 },
      { foodId: "171705", grams: 55 },
    ],
  },
  {
    id: "mn-lentil-rice-carrots",
    name: "Lentils, brown rice & roasted carrots",
    slot: "main",
    note: "Hearty unsalted lentil bowl with brown rice, carrots, spinach, and olive oil.",
    ingredients: [
      { foodId: "172421", grams: 145 },
      { foodId: "169704", grams: 175 },
      { foodId: "170393", grams: 110 },
      { foodId: "168463", grams: 90 },
      { foodId: "171413", grams: 10 },
    ],
  },
  {
    id: "mn-chickpea-sweetpotato-broccoli",
    name: "Chickpea, sweet potato & broccoli plate",
    slot: "main",
    note: "Low-sodium plate featuring chickpeas, sweet potato, broccoli, and bell pepper.",
    ingredients: [
      { foodId: "173757", grams: 140 },
      { foodId: "168483", grams: 185 },
      { foodId: "169967", grams: 120 },
      { foodId: "170108", grams: 90 },
      { foodId: "171413", grams: 10 },
    ],
  },
  {
    id: "mn-chickpea-quinoa-veg",
    name: "Chickpea, quinoa & tomato plate",
    slot: "main",
    note: "Bright plant-forward bowl with peppers, tomatoes, and extra-virgin olive oil.",
    ingredients: [
      { foodId: "173757", grams: 135 },
      { foodId: "168917", grams: 180 },
      { foodId: "170108", grams: 100 },
      { foodId: "170457", grams: 110 },
      { foodId: "171413", grams: 10 },
    ],
  },
  // Main meals — Soy / Chicken / Salmon
  {
    id: "mn-tofu-rice-broccoli",
    name: "Firm tofu, brown rice & broccoli",
    slot: "main",
    note: "Combine cooked tofu, brown rice, broccoli, and red bell pepper.",
    ingredients: [
      { foodId: "172475", grams: 135 },
      { foodId: "169704", grams: 165 },
      { foodId: "169967", grams: 125 },
      { foodId: "170108", grams: 95 },
      { foodId: "171413", grams: 10 },
    ],
  },
  {
    id: "mn-tofu-quinoa-spinach",
    name: "Firm tofu, quinoa & spinach plate",
    slot: "main",
    note: "Protein-rich tofu paired with quinoa, spinach, carrots, and olive oil.",
    ingredients: [
      { foodId: "172475", grams: 135 },
      { foodId: "168917", grams: 165 },
      { foodId: "168463", grams: 110 },
      { foodId: "170393", grams: 95 },
      { foodId: "171413", grams: 10 },
    ],
  },
  {
    id: "mn-chicken-rice-broccoli",
    name: "Roasted chicken, brown rice & broccoli",
    slot: "main",
    note: "Skinless chicken breast with whole-grain brown rice, broccoli, and carrots.",
    ingredients: [
      { foodId: "171477", grams: 125 },
      { foodId: "169704", grams: 160 },
      { foodId: "169967", grams: 130 },
      { foodId: "170393", grams: 90 },
      { foodId: "171413", grams: 10 },
    ],
  },
  {
    id: "mn-chicken-sweetpotato",
    name: "Roasted chicken & sweet potato plate",
    slot: "main",
    note: "Balanced high-protein plate with baked sweet potato, broccoli, and carrots.",
    ingredients: [
      { foodId: "171477", grams: 125 },
      { foodId: "168483", grams: 180 },
      { foodId: "169967", grams: 120 },
      { foodId: "170393", grams: 90 },
      { foodId: "171413", grams: 10 },
    ],
  },
  {
    id: "mn-salmon-quinoa-peppers",
    name: "Atlantic salmon, quinoa & peppers",
    slot: "main",
    note: "Omega-3-rich salmon with quinoa, bell pepper, spinach, and olive oil.",
    ingredients: [
      { foodId: "175168", grams: 120 },
      { foodId: "168917", grams: 160 },
      { foodId: "170108", grams: 115 },
      { foodId: "168463", grams: 100 },
      { foodId: "171413", grams: 8 },
    ],
  },
  {
    id: "mn-salmon-rice-broccoli",
    name: "Atlantic salmon & brown rice plate",
    slot: "main",
    note: "Cooked salmon paired with brown rice, broccoli, and fresh tomato.",
    ingredients: [
      { foodId: "175168", grams: 120 },
      { foodId: "169704", grams: 160 },
      { foodId: "169967", grams: 125 },
      { foodId: "170457", grams: 100 },
      { foodId: "171413", grams: 8 },
    ],
  },
  // Extended main templates
  {
    id: "mn-ext-moong-rice-cucumber",
    name: "Moong dal, brown rice & cucumber salad",
    slot: "main",
    note: "Light, high-fiber moong dal served with brown rice, cucumber, and spinach.",
    isExtendedOnly: true,
    ingredients: [
      { foodId: "ext-moong-dal", grams: 160 },
      { foodId: "169704", grams: 160 },
      { foodId: "ext-cucumber", grams: 110 },
      { foodId: "168463", grams: 90 },
      { foodId: "171413", grams: 8 },
    ],
  },

  // Snacks — Plant / Allergen-Free core
  {
    id: "sn-carrot-chickpea",
    name: "Carrots & smashed chickpeas",
    slot: "snack",
    note: "Mash cooked unsalted chickpeas with lemon/water; serve with carrot sticks.",
    ingredients: [
      { foodId: "170393", grams: 110 },
      { foodId: "173757", grams: 100 },
    ],
  },
  {
    id: "sn-apple-lentil",
    name: "Apple & savory lentil cup",
    slot: "snack",
    note: "Sliced crisp apple alongside a small portion of unsalted cooked lentils.",
    ingredients: [
      { foodId: "171688", grams: 150 },
      { foodId: "172421", grams: 95 },
    ],
  },
  {
    id: "sn-pepper-blackbean",
    name: "Bell pepper strips & black beans",
    slot: "snack",
    note: "Crunchy sweet red bell pepper served with seasoned unsalted black beans.",
    ingredients: [
      { foodId: "170108", grams: 100 },
      { foodId: "173735", grams: 95 },
    ],
  },
  {
    id: "sn-banana-avocado",
    name: "Banana & avocado snack plate",
    slot: "snack",
    note: "Potassium-rich snack pairing fresh banana with sliced raw avocado.",
    ingredients: [
      { foodId: "173944", grams: 115 },
      { foodId: "171705", grams: 55 },
    ],
  },
  {
    id: "sn-berry-oat-cup",
    name: "Strawberries & chilled oats",
    slot: "snack",
    note: "Light fiber-rich cup of unsweetened cooked oats and raw strawberries.",
    ingredients: [
      { foodId: "167762", grams: 120 },
      { foodId: "173905", grams: 110 },
    ],
  },
  {
    id: "sn-avocado-toast",
    name: "Avocado whole-wheat toast",
    slot: "snack",
    note: "Top one slice of whole-wheat bread with sliced avocado.",
    ingredients: [
      { foodId: "171705", grams: 60 },
      { foodId: "172688", grams: 35 },
    ],
  },
  // Snacks — dairy / nuts / peanuts
  {
    id: "sn-apple-almond",
    name: "Apple & almonds",
    slot: "snack",
    note: "Sliced apple with raw unsalted almonds.",
    ingredients: [
      { foodId: "171688", grams: 150 },
      { foodId: "170567", grams: 25 },
    ],
  },
  {
    id: "sn-yogurt-berry",
    name: "Greek yogurt & strawberries",
    slot: "snack",
    note: "Top plain nonfat Greek yogurt with fresh strawberries.",
    ingredients: [
      { foodId: "170894", grams: 170 },
      { foodId: "167762", grams: 130 },
    ],
  },
  {
    id: "sn-banana-peanut",
    name: "Banana & peanut butter",
    slot: "snack",
    note: "Serve sliced banana with unsalted smooth peanut butter.",
    ingredients: [
      { foodId: "173944", grams: 115 },
      { foodId: "172470", grams: 24 },
    ],
  },
  // Extended snack templates
  {
    id: "sn-ext-makhana-guava",
    name: "Roasted makhana & fresh guava",
    slot: "snack",
    note: "Air-roasted unsalted foxnuts paired with fiber-rich fresh guava.",
    isExtendedOnly: true,
    ingredients: [
      { foodId: "ext-makhana", grams: 30 },
      { foodId: "ext-guava", grams: 120 },
    ],
  },
  {
    id: "sn-ext-tahini-cucumber",
    name: "Cucumber & tahini dip",
    slot: "snack",
    note: "Fresh cucumber rounds served with unsalted sesame tahini.",
    isExtendedOnly: true,
    ingredients: [
      { foodId: "ext-cucumber", grams: 120 },
      { foodId: "ext-tahini", grams: 20 },
    ],
  },
  {
    id: "sn-ext-chia-berry",
    name: "Chia seeds & blueberries",
    slot: "snack",
    note: "Soaked chia seeds topped with fresh blueberries.",
    isExtendedOnly: true,
    ingredients: [
      { foodId: "ext-chia", grams: 20 },
      { foodId: "171711", grams: 100 },
    ],
  },
];
