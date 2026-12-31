export const specs={
  "hemoglobin_g_dl": {
    "label": "Hemoglobin",
    "pattern": "(?:ha?emoglobin(?:\\s*\\(\\s*hb\\s*\\))?|hb|hgb)",
    "unit": "g/dL",
    "bounds": [
      0,
      35
    ],
    "units": {
      "g/dl": 1,
      "gm/dl": 1,
      "g/l": 0.1
    },
    "panel": "CBC"
  },
  "wbc_k_ul": {
    "label": "White blood cell count",
    "pattern": "(?:total\\s+leu[ck]ocyte\\s+count(?:\\s*\\(\\s*tlc\\s*\\))?|total\\s+wbc\\s+count|white\\s+blood\\s+(?:cell|corpuscle)\\s+count|wbc(?:\\s+count)?|tlc)",
    "unit": "10^3/uL",
    "bounds": [
      0,
      1000
    ],
    "units": {
      "103/ul": 1,
      "x103/ul": 1,
      "109/l": 1,
      "x109/l": 1,
      "k/ul": 1,
      "/ul": 0.001,
      "cells/ul": 0.001,
      "/cumm": 0.001,
      "cells/cumm": 0.001,
      "/mm3": 0.001,
      "cumm": 0.001,
      "cells/mm3": 0.001
    },
    "panel": "CBC"
  },
  "rbc_m_ul": {
    "label": "Red blood cell count",
    "pattern": "(?:total\\s+rbc\\s+count|red\\s+blood\\s+(?:cell|corpuscle)\\s+count|rbc(?:\\s+count)?)",
    "unit": "10^6/uL",
    "bounds": [
      0,
      20
    ],
    "units": {
      "106/ul": 1,
      "x106/ul": 1,
      "1012/l": 1,
      "x1012/l": 1,
      "million/cumm": 1,
      "mill/cumm": 1,
      "mil/cumm": 1,
      "million/ul": 1,
      "m/ul": 1
    },
    "panel": "CBC"
  },
  "platelets_k_ul": {
    "label": "Platelet count",
    "pattern": "(?:platelet\\s+count(?:s)?|platelets?|plt)",
    "unit": "10^3/uL",
    "bounds": [
      0,
      2000
    ],
    "units": {
      "103/ul": 1,
      "x103/ul": 1,
      "109/l": 1,
      "x109/l": 1,
      "k/ul": 1,
      "/ul": 0.001,
      "cells/ul": 0.001,
      "/cumm": 0.001,
      "cells/cumm": 0.001,
      "/mm3": 0.001,
      "cumm": 0.001,
      "cells/mm3": 0.001,
      "lakh/cumm": 100,
      "lacs/cumm": 100
    },
    "panel": "CBC"
  },
  "hematocrit_pct": {
    "label": "Hematocrit",
    "pattern": "(?:ha?ematocrit(?:\\s*\\(\\s*pcv\\s*\\))?|packed\\s+cell\\s+volume|hct|pcv)",
    "unit": "%",
    "bounds": [
      0,
      100
    ],
    "units": {
      "%": 1,
      "percent": 1
    },
    "panel": "CBC"
  },
  "mcv_fl": {
    "label": "Mean corpuscular volume",
    "pattern": "(?:mean\\s+corpuscular\\s+volume(?:\\s*\\(\\s*mcv\\s*\\))?|mcv)",
    "unit": "fL",
    "bounds": [
      0,
      250
    ],
    "units": {
      "fl": 1
    },
    "panel": "CBC"
  },
  "mch_pg": {
    "label": "Mean corpuscular hemoglobin",
    "pattern": "(?:mean\\s+cell\\s+ha?emoglobin(?:\\s*\\(\\s*mch\\s*\\))?|mean\\s+corpuscular\\s+ha?emoglobin(?:\\s*\\(\\s*mch\\s*\\))?|mch)",
    "unit": "pg",
    "bounds": [
      0,
      100
    ],
    "units": {
      "pg": 1
    },
    "panel": "CBC"
  },
  "mchc_g_dl": {
    "label": "Mean corpuscular hemoglobin concentration",
    "pattern": "(?:mean\\s+(?:cell|corpuscular)\\s+ha?emoglobin\\s+concentration(?:\\s*\\(\\s*mchc\\s*\\))?|mchc)",
    "unit": "g/dL",
    "bounds": [
      0,
      80
    ],
    "units": {
      "g/dl": 1,
      "gm/dl": 1,
      "g/l": 0.1
    },
    "panel": "CBC"
  },
  "rdw_cv_pct": {
    "label": "RDW-CV",
    "pattern": "(?:rdw[\\s-]*cv|red\\s+cell\\s+distribution\\s+width[\\s-]*cv)",
    "unit": "%",
    "bounds": [
      0,
      100
    ],
    "units": {
      "%": 1,
      "percent": 1
    },
    "panel": "CBC"
  },
  "rdw_sd_fl": {
    "label": "RDW-SD",
    "pattern": "(?:rdw[\\s-]*sd|red\\s+cell\\s+distribution\\s+width[\\s-]*sd)",
    "unit": "fL",
    "bounds": [
      0,
      250
    ],
    "units": {
      "fl": 1
    },
    "panel": "CBC"
  },
  "mpv_fl": {
    "label": "Mean platelet volume",
    "pattern": "(?:mean\\s+platelet\\s+volume(?:\\s*\\(\\s*mpv\\s*\\))?|mpv)",
    "unit": "fL",
    "bounds": [
      0,
      100
    ],
    "units": {
      "fl": 1
    },
    "panel": "CBC"
  },
  "neutrophils_pct": {
    "label": "Neutrophils",
    "pattern": "(?:neutrophils?(?:\\s*\\(%\\))?)",
    "unit": "%",
    "bounds": [
      0,
      100
    ],
    "units": {
      "%": 1,
      "percent": 1
    },
    "panel": "CBC differential"
  },
  "lymphocytes_pct": {
    "label": "Lymphocytes",
    "pattern": "(?:lymphocytes?(?:\\s*\\(%\\))?)",
    "unit": "%",
    "bounds": [
      0,
      100
    ],
    "units": {
      "%": 1,
      "percent": 1
    },
    "panel": "CBC differential"
  },
  "monocytes_pct": {
    "label": "Monocytes",
    "pattern": "(?:monocytes?(?:\\s*\\(%\\))?)",
    "unit": "%",
    "bounds": [
      0,
      100
    ],
    "units": {
      "%": 1,
      "percent": 1
    },
    "panel": "CBC differential"
  },
  "eosinophils_pct": {
    "label": "Eosinophils",
    "pattern": "(?:eosinophils?(?:\\s*\\(%\\))?)",
    "unit": "%",
    "bounds": [
      0,
      100
    ],
    "units": {
      "%": 1,
      "percent": 1
    },
    "panel": "CBC differential"
  },
  "basophils_pct": {
    "label": "Basophils",
    "pattern": "(?:basophils?(?:\\s*\\(%\\))?)",
    "unit": "%",
    "bounds": [
      0,
      100
    ],
    "units": {
      "%": 1,
      "percent": 1
    },
    "panel": "CBC differential"
  },
  "total_cholesterol_mg_dl": {
    "label": "Total cholesterol",
    "pattern": "(?:total\\s+cholesterol|cholesterol\\s*,?\\s*total)",
    "unit": "mg/dL",
    "bounds": [
      0,
      2000
    ],
    "units": {
      "mg/dl": 1,
      "mmol/l": 38.67
    },
    "panel": "Lipid"
  },
  "random_glucose_mg_dl": {
    "label": "Random glucose",
    "pattern": "(?:random\\s+(?:blood\\s+|plasma\\s+)?(?:glucose|sugar)|rbs)",
    "unit": "mg/dL",
    "bounds": [
      0,
      2000
    ],
    "units": {
      "mg/dl": 1,
      "mmol/l": 18.018
    },
    "panel": "Metabolic"
  },
  "creatinine_mg_dl": {
    "label": "Creatinine (reported)",
    "pattern": "(?:(?:serum\\s+)?creatinine(?!\\s+(?:clearance|ratio)))",
    "unit": "mg/dL",
    "bounds": [
      0,
      100
    ],
    "units": {
      "mg/dl": 1,
      "umol/l": 0.011312217194570135
    },
    "panel": "Kidney"
  },
  "bun_mg_dl": {
    "label": "Blood urea nitrogen",
    "pattern": "(?:blood\\s+urea\\s+nitrogen(?:\\s*\\(\\s*bun\\s*\\))?|bun)",
    "unit": "mg/dL",
    "bounds": [
      0,
      500
    ],
    "units": {
      "mg/dl": 1
    },
    "panel": "Kidney"
  },
  "urea_mg_dl": {
    "label": "Blood urea",
    "pattern": "(?:(?:blood|serum)\\s+urea(?!\\s+nitrogen)|urea(?!\\s+nitrogen))",
    "unit": "mg/dL",
    "bounds": [
      0,
      1000
    ],
    "units": {
      "mg/dl": 1,
      "mmol/l": 6.006
    },
    "panel": "Kidney"
  },
  "egfr_ml_min": {
    "label": "eGFR",
    "pattern": "(?:estimated\\s+glomerular\\s+filtration\\s+rate(?:\\s*\\(\\s*egfr\\s*\\))?|egfr)",
    "unit": "mL/min/1.73m\u00b2",
    "bounds": [
      0,
      300
    ],
    "units": {
      "ml/min/173m2": 1
    },
    "panel": "Kidney"
  },
  "sodium_mmol_l": {
    "label": "Sodium",
    "pattern": "(?:(?:serum\\s+)?sodium(?:\\s*\\(\\s*na\\+?\\s*\\))?|na\\+?)",
    "unit": "mmol/L",
    "bounds": [
      0,
      300
    ],
    "units": {
      "mmol/l": 1,
      "meq/l": 1
    },
    "panel": "Electrolytes"
  },
  "potassium_mmol_l": {
    "label": "Potassium",
    "pattern": "(?:(?:serum\\s+)?potassium(?:\\s*\\(\\s*k\\+?\\s*\\))?|k\\+)",
    "unit": "mmol/L",
    "bounds": [
      0,
      30
    ],
    "units": {
      "mmol/l": 1,
      "meq/l": 1
    },
    "panel": "Electrolytes"
  },
  "chloride_mmol_l": {
    "label": "Chloride",
    "pattern": "(?:(?:serum\\s+)?chloride(?:\\s*\\(\\s*cl-?\\s*\\))?)",
    "unit": "mmol/L",
    "bounds": [
      0,
      300
    ],
    "units": {
      "mmol/l": 1,
      "meq/l": 1
    },
    "panel": "Electrolytes"
  },
  "calcium_mg_dl": {
    "label": "Calcium (reported)",
    "pattern": "(?:(?:serum\\s+|total\\s+)?calcium)",
    "unit": "mg/dL",
    "bounds": [
      0,
      40
    ],
    "units": {
      "mg/dl": 1,
      "mmol/l": 4.008
    },
    "panel": "Electrolytes"
  },
  "alt_u_l": {
    "label": "ALT (SGPT)",
    "pattern": "(?:alanine\\s+aminotransferase(?:\\s*\\(\\s*alt\\s*\\))?|alt(?:\\s*\\(\\s*sgpt\\s*\\))?|sgpt(?:\\s*\\(\\s*alt\\s*\\))?)",
    "unit": "U/L",
    "bounds": [
      0,
      50000
    ],
    "units": {
      "u/l": 1,
      "iu/l": 1,
      "u/litre": 1
    },
    "panel": "Liver"
  },
  "ast_u_l": {
    "label": "AST (SGOT)",
    "pattern": "(?:aspartate\\s+aminotransferase(?:\\s*\\(\\s*ast\\s*\\))?|ast(?:\\s*\\(\\s*sgot\\s*\\))?|sgot(?:\\s*\\(\\s*ast\\s*\\))?)",
    "unit": "U/L",
    "bounds": [
      0,
      50000
    ],
    "units": {
      "u/l": 1,
      "iu/l": 1,
      "u/litre": 1
    },
    "panel": "Liver"
  },
  "alp_u_l": {
    "label": "Alkaline phosphatase",
    "pattern": "(?:alkaline\\s+phosphatase(?:\\s*\\(\\s*alp\\s*\\))?|alp)",
    "unit": "U/L",
    "bounds": [
      0,
      50000
    ],
    "units": {
      "u/l": 1,
      "iu/l": 1,
      "u/litre": 1
    },
    "panel": "Liver"
  },
  "total_bilirubin_mg_dl": {
    "label": "Total bilirubin",
    "pattern": "(?:total\\s+bilirubin|bilirubin\\s*,?\\s*total)",
    "unit": "mg/dL",
    "bounds": [
      0,
      100
    ],
    "units": {
      "mg/dl": 1,
      "umol/l": 0.05846585594013096
    },
    "panel": "Liver"
  },
  "albumin_g_dl": {
    "label": "Albumin (reported)",
    "pattern": "(?:(?:serum\\s+)?albumin(?!\\s+(?:ratio|creatinine)))",
    "unit": "g/dL",
    "bounds": [
      0,
      20
    ],
    "units": {
      "g/dl": 1,
      "gm/dl": 1,
      "g/l": 0.1
    },
    "panel": "Liver"
  },
  "total_protein_g_dl": {
    "label": "Total protein",
    "pattern": "(?:total\\s+protein|protein\\s*,?\\s*total)",
    "unit": "g/dL",
    "bounds": [
      0,
      25
    ],
    "units": {
      "g/dl": 1,
      "gm/dl": 1,
      "g/l": 0.1
    },
    "panel": "Liver"
  },
  "ft4_ng_dl": {
    "label": "Free T4",
    "pattern": "(?:free\\s+(?:thyroxine|t4)(?:\\s*\\(\\s*ft4\\s*\\))?|ft4)",
    "unit": "ng/dL",
    "bounds": [
      0,
      100
    ],
    "units": {
      "ng/dl": 1,
      "pmol/l": 0.07770007770007771
    },
    "panel": "Thyroid"
  },
  "ft3_pg_ml": {
    "label": "Free T3",
    "pattern": "(?:free\\s+(?:triiodothyronine|t3)(?:\\s*\\(\\s*ft3\\s*\\))?|ft3)",
    "unit": "pg/mL",
    "bounds": [
      0,
      100
    ],
    "units": {
      "pg/ml": 1,
      "pmol/l": 0.6510416666666666
    },
    "panel": "Thyroid"
  },
  "height_cm": {
    "label": "Height",
    "pattern": "(?:height)",
    "unit": "cm",
    "bounds": [
      30,
      280
    ],
    "units": {
      "cm": 1,
      "m": 100
    },
    "panel": "Measurements"
  },
  "weight_kg": {
    "label": "Weight",
    "pattern": "(?:weight)",
    "unit": "kg",
    "bounds": [
      1,
      500
    ],
    "units": {
      "kg": 1,
      "lb": 0.45359237,
      "lbs": 0.45359237
    },
    "panel": "Measurements"
  },
  "waist_cm": {
    "label": "Waist circumference",
    "pattern": "(?:waist\\s+circumference)",
    "unit": "cm",
    "bounds": [
      10,
      350
    ],
    "units": {
      "cm": 1,
      "in": 2.54
    },
    "panel": "Measurements"
  },
  "systolic_bp": {
    "label": "Systolic BP",
    "pattern": "(?:systolic\\s+(?:blood\\s+pressure|bp))",
    "unit": "mmHg",
    "bounds": [
      20,
      350
    ],
    "units": {
      "mmhg": 1
    },
    "panel": "Measurements"
  },
  "diastolic_bp": {
    "label": "Diastolic BP",
    "pattern": "(?:diastolic\\s+(?:blood\\s+pressure|bp))",
    "unit": "mmHg",
    "bounds": [
      10,
      250
    ],
    "units": {
      "mmhg": 1
    },
    "panel": "Measurements"
  },
  "age_years": {
    "label": "Age",
    "pattern": "(?:age(?:\\s+in\\s+years)?)",
    "unit": "years",
    "bounds": [
      18,
      120
    ],
    "units": {
      "years": 1,
      "year": 1,
      "yrs": 1,
      "yr": 1
    },
    "panel": "Demographics"
  },
  "bmi": {
    "label": "BMI",
    "pattern": "(?:body\\s+mass\\s+index(?:\\s*\\(\\s*bmi\\s*\\))?|bmi)",
    "unit": "kg/m\u00b2",
    "bounds": [
      8,
      150
    ],
    "units": {
      "kg/m2": 1
    },
    "panel": "Measurements"
  },
  "fasting_glucose_mg_dl": {
    "label": "Fasting glucose",
    "pattern": "(?:fasting\\s+(?:blood\\s+|plasma\\s+|serum\\s+)?glucose|glucose\\s*[,(/-]?\\s*fasting\\s*\\)?)",
    "unit": "mg/dL",
    "bounds": [
      1,
      2000
    ],
    "units": {
      "mg/dl": 1,
      "mmol/l": 18.018
    },
    "panel": "Metabolic"
  },
  "hba1c_pct": {
    "label": "HbA1c",
    "pattern": "(?:glycohemoglobin(?:\\s*\\(\\s*hba\\s*1c\\s*\\))?|hemoglobin\\s*a1c|hba\\s*1c|glycated\\s+hemoglobin|a1c)",
    "unit": "%",
    "bounds": [
      1,
      40
    ],
    "units": {
      "%": 1,
      "percent": 1
    },
    "panel": "Metabolic"
  },
  "triglycerides_mg_dl": {
    "label": "Triglycerides",
    "pattern": "(?:triglycerides?|triglyceride\\s+level)",
    "unit": "mg/dL",
    "bounds": [
      0,
      20000
    ],
    "units": {
      "mg/dl": 1,
      "mmol/l": 88.57
    },
    "panel": "Lipid"
  },
  "hdl_mg_dl": {
    "label": "HDL",
    "pattern": "(?:hdl(?:[-\\s]+(?:cholesterol|c))?|high[-\\s]+density\\s+lipoprotein(?:\\s+cholesterol)?)",
    "unit": "mg/dL",
    "bounds": [
      0,
      500
    ],
    "units": {
      "mg/dl": 1,
      "mmol/l": 38.67
    },
    "panel": "Lipid"
  },
  "ldl_mg_dl": {
    "label": "LDL",
    "pattern": "(?:ldl(?:[-\\s]+(?:cholesterol|c))?|low[-\\s]+density\\s+lipoprotein(?:\\s+cholesterol)?)",
    "unit": "mg/dL",
    "bounds": [
      0,
      1500
    ],
    "units": {
      "mg/dl": 1,
      "mmol/l": 38.67
    },
    "panel": "Lipid"
  },
  "tsh_miu_l": {
    "label": "TSH",
    "pattern": "(?:tsh|thyroid[-\\s]+stimulating\\s+hormone)",
    "unit": "mIU/L",
    "bounds": [
      0,
      1000
    ],
    "units": {
      "miu/l": 1,
      "uiu/ml": 1
    },
    "panel": "Thyroid"
  }
};
