/**
 * Board-Level Obesity Medicine Encyclopedia (ABOM / OMA / Endocrine Society / AHA / ADA / IARC-CDC).
 * Strictly educational, non-diagnostic, and non-prescribing.
 */

export interface ObesityTopicEntry {
  id: string;
  title: string;
  keywords: RegExp;
  summary: string;
  keyPoints: string[];
  practicalSteps: string[];
  clinicianDiscussion: string;
  guidelineSource: string;
}

export const OBESITY_KNOWLEDGE_BASE: ObesityTopicEntry[] = [
  {
    id: "obesity_staging",
    title: "Obesity Classification, Visceral Fat & Clinical Staging (EOSS)",
    keywords: /\b(bmi|class\s*[123i]+|eoss|edmonton|stag(?:e|ing)|asian\s*cutoff|visceral|belly\s*fat|abdominal\s*fat|waist[\s-]*to[\s-]*height|body\s*composition|subcutaneous|obesity|obesety|obesty|obesitiy|obesity\s*biology|everything\s*about\s*obesity)\b/i,
    summary:
      "Modern **Obesity Medicine** treats obesity as a complex, chronic, relapsing neuro-endocrine condition—not a willpower failure. Clinicians evaluate **BMI classes**, **waist circumference / waist-to-height ratio (<0.50)**, **visceral adipose tissue**, and the **Edmonton Obesity Staging System (EOSS Stages 0–4)** to capture metabolic, mechanical, and mental health impact beyond scale weight.",
    keyPoints: [
      "**BMI Classes & Ethnic Cutoffs:** Overweight `25.0–29.9`, Class I `30.0–34.9`, Class II `35.0–39.9`, Class III `≥40.0 kg/m²`. Because Asian adults accumulate visceral fat at lower weights, metabolic risk cutoffs start earlier (**≥23 overweight / ≥25 obesity**).",
      "**Why Waist Beats BMI Alone:** Deep **visceral fat** around liver, pancreas, and intestines releases inflammatory adipokines (IL-6, TNF-α → nudging **hs-CRP** & **ESR** up). Risk rises above **>40 in (102 cm) men / >35 in (88 cm) women** or **Waist-to-Height Ratio ≥0.50**.",
      "**Edmonton Obesity Staging System (EOSS):** Stage 0 (no risk factors) → Stage 1 (subclinical borderline BP/sugar/lipids) → Stage 2 (established T2D, HTN, OSA, PCOS, MASLD, osteoarthritis) → Stage 3 (end-organ damage) → Stage 4 (severe disability/functional limits).",
    ],
    practicalSteps: [
      "Track **waist circumference** (relaxed exhale at navel) monthly alongside labs—not scale weight alone.",
      "Pair BMI with **HbA1c, fasting lipids, blood pressure, ALT/AST, uric acid, and hs-CRP** for a complete staging picture.",
      "Target sustainable **5–10%+ visceral fat reduction**, which improves metabolic markers dramatically even if BMI stays above 25.",
    ],
    clinicianDiscussion:
      "Ask an **Obesity Medicine (ABOM)** physician or PCP to stage your metabolic health using EOSS criteria alongside blood tests rather than BMI alone.",
    guidelineSource: "ABOM / OMA & EOSS Clinical Staging",
  },
  {
    id: "obesity_biology_plateaus",
    title: "Root Biology, Appetite Hormones, Set Point & Weight-Loss Plateaus",
    keywords: /\b(plateau|stuck|stopped\s*losing|not\s*losing|leptin|ghrelin|glp[\s-]*1|gip|pyy|appetite|craving|hunger|set\s*point|metabolic\s*adaptation|adaptive\s*thermogenesis|microbiome|weight[\s-]*promoting|steroid.*weight|antidepressant.*weight)\b/i,
    summary:
      "Fat tissue acts as an active **endocrine organ**. When calories drop, your brain's hypothalamus defends its established fat-mass **set point** through **adaptive thermogenesis**, higher **ghrelin** (hunger), **leptin resistance** (blunted fullness), and lower gut satiety hormones (**GLP-1, GIP, PYY**)—making weight-loss plateaus completely normal biology.",
    keyPoints: [
      "**Defended Set Point & Adaptive Thermogenesis:** Resting metabolic rate and subconscious daily movement (**NEAT**) dip modestly during weight loss, shrinking your calorie deficit over time.",
      "**Hormonal Pushback:** Elevated **IL-6 / TNF-α**, insulin resistance, **cortisol** from sleep debt (<7 hrs), and altered **gut microbiome** energy harvest amplify cravings.",
      "**Weight-Promoting Medications Doctors Review:** Corticosteroids, certain antidepressants (e.g., paroxetine, mirtazapine), atypical antipsychotics, insulin/sulfonylureas, some beta-blockers, and certain anti-seizure meds can drive weight gain.",
    ],
    practicalSteps: [
      "Avoid crash diets (<1,200 kcal/day without supervision)—they burn muscle and trigger strong metabolic rebound.",
      "Anchor every meal with **25–35 g protein** + **soluble fiber** to naturally support GLP-1/PYY satiety.",
      "Audit daily step count (**NEAT**), sleep duration (**7–9 hrs**), and discuss weight-neutral medication swaps with your prescriber (never stop a drug on your own).",
    ],
    clinicianDiscussion:
      "If weight plateaus for **8–12 weeks** despite consistent habits, ask your doctor to evaluate **TSH**, **sleep apnea**, **current medications**, and evidence-based medical weight-care options.",
    guidelineSource: "Endocrine Society & OMA Biology",
  },
  {
    id: "obesity_diseases_multisystem",
    title: "All 20+ Obesity-Related Diseases Across Every Organ System",
    keywords: /\b(diseases?|comorbid|conditions?|complications?|everything\s*about\s*obesity|fatty\s*liver.*sleep\s*apnea|masld|mash|pcos|hypogonadism|hfpef|afib|dvt|gallstone|gerd|osteoarthritis|acanthosis|hidradenitis|iih|lymphedema|incontinence|ckd|glomerulopathy|asthma|ohs|pancreatitis|organ\s*system)\b/i,
    summary:
      "Because excess visceral fat drives **insulin resistance**, **chronic low-grade inflammation**, **hormonal shifts**, and **mechanical joint/airway load**, obesity influences health across nearly every organ system—and **5–10% sustained weight loss** measurably improves most of these conditions.",
    keyPoints: [
      "**Endocrine & Metabolic:** Prediabetes & Type 2 Diabetes (`HbA1c`, `FPG`, `Fasting Insulin`), Metabolic Syndrome, **PCOS** (irregular periods/insulin-driven androgens), Male **obesity-associated hypogonadism** (low testosterone), and thyroid interplay.",
      "**Cardiovascular:** Essential & resistant **Hypertension**, Atherogenic Dyslipidemia (high `TG`, low `HDL`, high `ApoB`), Coronary Artery Disease, **HFpEF** (stiff-heart failure), **Atrial Fibrillation**, and DVT/PE venous clot risk.",
      "**Liver & GI:** **MASLD/MASH** (metabolic fatty liver → fibrosis; `ALT/AST`, `FIB-4`, FibroScan), **Gallstones** (including during *rapid* weight loss), **GERD / Barrett's esophagus**, and pancreatitis risk with triglycerides ≥500 mg/dL.",
      "**Kidney & Urologic:** Obesity-related **glomerulopathy / CKD** (`eGFR`, `uACR`), **hyperuricemia / gout / kidney stones**, and stress urinary incontinence.",
      "**Pulmonary & Sleep:** **Obstructive Sleep Apnea (OSA)**, Obesity Hypoventilation Syndrome (**OHS**), and harder-to-control **asthma**.",
      "**Musculoskeletal, Skin & Neurologic:** Knee/hip **osteoarthritis**, low-back disc strain, plantar fasciitis, **acanthosis nigricans** (dark velvety neck/underarm patches signaling insulin resistance), hidradenitis suppurativa, intertrigo, lymphedema, **idiopathic intracranial hypertension (IIH)**, migraine frequency, depression/anxiety, and **binge-eating disorder (BED)**.",
    ],
    practicalSteps: [
      "Complete annual preventive screening: resting BP, waist size, fasting lipids, HbA1c, liver enzymes (ALT/AST), kidney panel (eGFR + uACR), and sleep-apnea check if snoring.",
      "Lose weight **gradually (0.5–1.5 lb/week)** to minimize gallstone risk and protect lean muscle.",
      "Use joint-safe low-impact exercise (swimming, stationary bike, elliptical, chair/band strength) when knees or back ache.",
    ],
    clinicianDiscussion:
      "Bring your reviewed lab panel to an **Obesity Medicine** or **Internal Medicine** specialist to screen early for silent drivers like **MASLD**, **OSA**, and **kidney albumin leakage**.",
    guidelineSource: "OMA, AHA/ACC, ADA & AASLD",
  },
  {
    id: "obesity_cancers",
    title: "All 13 Obesity-Linked Cancers & Preventive Screening (CDC / IARC)",
    keywords: /\b(cancer|oncolog|tumor|iarc|endometrial|postmenopausal\s*breast|colorectal|esophageal|renal\s*cell|hcc|hepatocellular|pancreatic|gallbladder|thyroid\s*cancer|ovarian|gastric\s*cardia|myeloma|meningioma)\b/i,
    summary:
      "Public health agencies (**CDC & IARC**) recognize **13 cancers** statistically associated with excess body fat—driven chiefly by **elevated insulin/IGF-1**, **aromatase estrogen conversion in adipose tissue**, and **chronic inflammation** (`hs-CRP`, `ESR`, IL-6). *Educational awareness only: higher statistical risk never means a diagnosis.*",
    keyPoints: [
      "**All 13 Recognized Obesity-Linked Cancers:** 1) Endometrial (uterine), 2) Postmenopausal Breast, 3) Colorectal, 4) Esophageal adenocarcinoma, 5) Kidney (renal cell), 6) Liver (HCC), 7) Pancreatic, 8) Gallbladder, 9) Thyroid, 10) Ovarian, 11) Gastric cardia, 12) Multiple Myeloma, and 13) Meningioma.",
      "**Key Biological Pathways:** Insulin & IGF-1 stimulate cell proliferation; adipose **aromatase** converts androgens into estrogen (raising endometrial & postmenopausal breast risk); chronic inflammation damages DNA repair.",
      "**Empowering Takeaway:** Routine age-appropriate screening + sustained **5–10%+ visceral fat reduction**, anti-inflammatory high-fiber eating, limiting alcohol, and non-smoking measurably lower long-term risk.",
    ],
    practicalSteps: [
      "Stay current on **USPSTF screenings** (colorectal FIT/colonoscopy, mammography, cervical screening as appropriate).",
      "Eliminate sugary drinks, minimize processed meats & alcohol, and target **25–38 g/day dietary fiber**.",
    ],
    clinicianDiscussion:
      "Ask your primary care doctor for a personalized cancer-screening timeline based on your age, sex, family history, and metabolic labs—remember **tumor markers alone cannot diagnose cancer**.",
    guidelineSource: "CDC / IARC & USPSTF Preventive Screening",
  },
  {
    id: "obesity_diet_mastery",
    title: "Clinical Obesity Diet Science & Condition-Specific Diet Protocols",
    keywords: /\b(best\s*(?:clinical\s*)?diet|diet\s*protocol|diet\s*pattern|mediterranean|dash|low[\s-]*gi|low[\s-]*carb|intermittent\s*fasting|time[\s-]*restricted|high[\s-]*protein|upf|ultra[\s-]*processed|grocery\s*swap|obesity.*uric\s*acid|obesity.*fatty\s*liver|obesity.*prediabetes|obesity.*pcos|obesity.*esr|obesity.*ckd)\b/i,
    summary:
      "No single fad diet wins for everyone—clinicians and Registered Dietitians match an evidence-based eating pattern to **your lab profile, comorbidities, budget, and food preferences**, anchored by a sustainable **300–500 kcal/day deficit**, **high protein (1.2–1.6 g/kg adjusted/ideal weight)**, and **25–38 g/day viscous soluble fiber**.",
    keyPoints: [
      "**Evidence-Based Pattern Comparison:** **Mediterranean** (strongest heart, liver & anti-inflammatory data) · **DASH** (gold standard for BP & low sodium) · **Low-GI / High-Fiber** (blunts HbA1c spikes) · **Plant-Forward / Veg / Vegan** (high fiber, lower LDL—watch B12) · **Low-Carb** (lowers TG/glucose; monitor LDL/ApoB!) · **Time-Restricted Eating** (can help satiety, *avoid with insulin/sulfonylureas or eating-disorder history*).",
      "**Condition-Specific Protocols:**\n  • **+ Prediabetes / T2D:** Meal sequencing (veggies/protein → complex carbs) + 15-min post-meal walks.\n  • **+ High BP:** DASH sodium **1,500–2,300 mg/day** + potassium-rich produce (unless CKD).\n  • **+ High TG / LDL:** Cut added sugars, refined flour & alcohol; boost soluble fiber (oats/beans) & omega-3 fats.\n  • **+ Fatty Liver (MASLD):** Mediterranean, **zero/minimal alcohol**, cut fructose/soda, 7–10% gradual weight loss.\n  • **+ High Uric Acid / Gout / Stones:** Hydrate **2.5–3 L/day** (if not fluid-restricted), limit organ meats/shellfish/beer/fructose, **AVOID crash fasting** (spikes uric acid!).\n  • **+ PCOS:** Anti-inflammatory low-GI + high-protein breakfast + strength training.\n  • **+ High ESR / hs-CRP:** Olive oil, berries, leafy greens, legumes, walnuts/flax; minimize ultra-processed foods (UPFs).\n  • **+ CKD (`eGFR <60` / high `K+`):** Refer to a **Renal Dietitian** before high-protein or high-potassium diets.",
    ],
    practicalSteps: [
      "Replace liquid calories (soda, juice, sweetened coffee) first—zero satiety penalty.",
      "Build budget-friendly staples: oats, dry lentils/beans, brown rice, eggs/tofu/Greek yogurt, frozen veggies, apples, peanut butter.",
      "Want an exact menu? Ask: **\"Build a 5-day budget diet chart PDF for my report\"** right here in chat!",
    ],
    clinicianDiscussion:
      "Review any aggressive calorie restriction, fasting window, or high-protein shift with your doctor or a **Registered Dietitian**—especially if you take diabetes meds or have reduced eGFR.",
    guidelineSource: "OMA, AHA/ACC, ADA, AASLD & ACR Nutrition",
  },
  {
    id: "obesity_exercise_medical_surgical",
    title: "Exercise, Joint Safety, Anti-Obesity Medications & Bariatric Surgery",
    keywords: /\b(exercise|workout|joint[\s-]*safe|low[\s-]*impact|swim|bike|elliptical|resistance|strength|neat|medication|drug|ozempic|wegovy|mounjaro|zepbound|semaglutide|tirzepatide|glp[\s-]*1\s*(?:med|shot|inject)|bariatric|surgery|sleeve|bypass|rygb|anti[\s-]*obesity|medical\s*weight)\b/i,
    summary:
      "Comprehensive medical weight care blends **joint-safe movement + muscle-preserving resistance training**, **behavioral/sleep therapy**, **FDA-approved anti-obesity medications (concepts only)**, and **metabolic/bariatric surgery** when clinically appropriate. *Mark2 Care never prescribes drugs or states medication dosages.*",
    keyPoints: [
      "**Movement & Joint-Safe Swaps:** Aim for **2–3x/week resistance training** (protects lean muscle & resting burn) + **150–300 min/week Zone-2 aerobic movement** + daily NEAT steps. If knees/hips/back hurt, swap running for **swimming, recumbent biking, elliptical, or seated band strength**.",
      "**Anti-Obesity Medication Classes (Educational Concept Only):** **GLP-1 receptor agonists**, **dual GIP/GLP-1 agonists**, and **non-incretin oral classes** work via brain/gut satiety circuits. ABOM clinicians weigh BMI (typically ≥30, or ≥27 with comorbidity), side effects, cost, and **high-protein + strength training to prevent muscle loss**. *Never start, stop, or adjust dosing without a licensed prescriber.*",
      "**Metabolic / Bariatric Surgery:** **Sleeve Gastrectomy** and **Roux-en-Y Gastric Bypass (RYGB)** are typically discussed in multidisciplinary centers for adults with **BMI ≥40**, **BMI ≥35 with comorbidities**, or selected **BMI 30–34.9 with uncontrolled T2D**—requiring lifelong vitamin/mineral monitoring.",
    ],
    practicalSteps: [
      "Start with 10–15 min gentle movement daily and progress gradually without triggering joint flares.",
      "Prepare your reviewed labs (`HbA1c`, lipids, `TSH`, `ALT/AST`, `eGFR`, `Vitamin D/B12`) before visiting an Obesity Medicine specialist.",
    ],
    clinicianDiscussion:
      "Ask a board-certified **Obesity Medicine (ABOM)** physician: *\"What are the benefits, risks, muscle-preservation protein targets, and long-term maintenance options that fit my labs and budget?\"*",
    guidelineSource: "ABOM, OMA, Endocrine Society & ASMBS",
  },
];

const EXPLICIT_STAGING_RE =
  /\b(bmi|class\s*[123i]+|eoss|edmonton|stag(?:e|ing)|asian\s*cutoff|visceral|belly\s*fat|abdominal\s*fat|waist[\s-]*to[\s-]*height|body\s*composition|subcutaneous|obesity\s*biology|everything\s*about\s*obesity)\b/i;

function scoreObesityEntry(entry: ObesityTopicEntry, query: string): number {
  const globalMatches = query.match(new RegExp(entry.keywords.source, "gi")) ?? [];
  if (globalMatches.length === 0) return 0;
  // Specific subtopics always outrank the broad default obesity_staging overview.
  if (entry.id === "obesity_staging") {
    return EXPLICIT_STAGING_RE.test(query) ? 20 + globalMatches.length : 1;
  }
  return 50 + globalMatches.length * 5;
}

export function matchObesityTopic(query: string): ObesityTopicEntry | null {
  const all = matchAllObesityTopics(query);
  return all[0] ?? null;
}

export function matchAllObesityTopics(query: string): ObesityTopicEntry[] {
  const scored = OBESITY_KNOWLEDGE_BASE.map((entry) => ({
    entry,
    score: scoreObesityEntry(entry, query),
  }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);

  if (scored.length > 0) {
    const hasSpecificSubtopic = scored.some((x) => x.entry.id !== "obesity_staging");
    const wantsExplicitStaging = EXPLICIT_STAGING_RE.test(query);
    if (hasSpecificSubtopic && !wantsExplicitStaging) {
      return scored
        .filter((x) => x.entry.id !== "obesity_staging")
        .slice(0, 3)
        .map((x) => x.entry);
    }
    if (wantsExplicitStaging) {
      const staging = scored.find((x) => x.entry.id === "obesity_staging");
      const others = scored.filter((x) => x.entry.id !== "obesity_staging").slice(0, 3);
      return [...(staging ? [staging] : []), ...others].map((x) => x.entry);
    }
    return scored.slice(0, 3).map((x) => x.entry);
  }

  if (/\b(obes\w*|weight|metabolism|metabolic|diet\s*tip|fat|lose|slimming|bmi)\b/i.test(query)) {
    return [OBESITY_KNOWLEDGE_BASE[0]];
  }
  return [];
}
