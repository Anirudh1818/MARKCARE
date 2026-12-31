import { US_EMERGENCY_AREAS, type ClinicianListing } from "../types/mark2";

export const PROTOTYPE_CLINICIANS: ClinicianListing[] = [
  {
    id: "demo-doc-mehta",
    name: "Dr. Ananya Mehta",
    credential: "MD",
    specialty: "Endocrinology",
    careFocuses: ["Blood sugar & metabolic health", "Obesity & weight care"],
    consultationMode: "Both",
    city: "Boston",
    state: "MA",
    zip: "02114",
    address: "55 Fruit St, Suite 400",
    phone: "617-555-0142",
    region: "United States",
    bio: "Prototype listing for metabolic health, thyroid (TSH/T3/T4), prediabetes, and structured HbA1c review visits.",
    isPrototypeListing: true,
  },
  {
    id: "demo-doc-patel",
    name: "Dr. Rohan Patel",
    credential: "MD, FACC",
    specialty: "Cardiology",
    careFocuses: ["High blood pressure", "Blood sugar & metabolic health"],
    consultationMode: "Telehealth",
    city: "Austin",
    state: "TX",
    zip: "78701",
    address: "601 E 15th St, Suite 220",
    phone: "512-555-0188",
    region: "United States",
    bio: "Prototype listing focused on hypertension pattern review, lipid panels, hs-CRP, and preventive heart care.",
    isPrototypeListing: true,
  },
  {
    id: "demo-doc-chen",
    name: "Dr. David Chen",
    credential: "MD",
    specialty: "Internal Medicine",
    careFocuses: ["High blood pressure", "Obesity & weight care"],
    consultationMode: "In-person",
    city: "Chicago",
    state: "IL",
    zip: "60611",
    address: "251 E Huron St, Floor 9",
    phone: "312-555-0164",
    region: "United States",
    bio: "Prototype primary care listing for longitudinal metabolic screenings, CBC/ESR follow-up, and annual physicals.",
    isPrototypeListing: true,
  },
  {
    id: "demo-doc-brooks",
    name: "Dr. Sarah Brooks",
    credential: "MD, FASN",
    specialty: "Nephrology",
    careFocuses: ["High blood pressure"],
    consultationMode: "Both",
    city: "New York",
    state: "NY",
    zip: "10016",
    address: "550 First Ave, Suite 510",
    phone: "212-555-0129",
    region: "United States",
    bio: "Prototype kidney specialist listing for eGFR, creatinine, uric acid, kidney stone prevention, and urine protein evaluation.",
    isPrototypeListing: true,
  },
  {
    id: "demo-doc-alvarez",
    name: "Dr. Mateo Alvarez",
    credential: "MD",
    specialty: "Gastroenterology",
    careFocuses: ["Obesity & weight care", "Blood sugar & metabolic health"],
    consultationMode: "Both",
    city: "Los Angeles",
    state: "CA",
    zip: "90024",
    address: "200 Medical Plaza, Suite 365",
    phone: "310-555-0177",
    region: "United States",
    bio: "Prototype GI/hepatology listing covering elevated AST/ALT/ALP, metabolic liver health (MASLD), and colorectal screening (FIT/CEA).",
    isPrototypeListing: true,
  },
  {
    id: "demo-doc-kim",
    name: "Dr. Hannah Kim",
    credential: "MD",
    specialty: "Oncology",
    careFocuses: ["Obesity & weight care", "Blood sugar & metabolic health", "High blood pressure"],
    consultationMode: "Telehealth",
    city: "Seattle",
    state: "WA",
    zip: "98109",
    address: "825 Eastlake Ave E",
    phone: "206-555-0193",
    region: "United States",
    bio: "Prototype oncology & preventive screening consultation listing for elevated tumor-marker review and specialist triage.",
    isPrototypeListing: true,
  },
  {
    id: "demo-doc-walker",
    name: "Dr. James Walker",
    credential: "MD",
    specialty: "Urology",
    careFocuses: ["High blood pressure"],
    consultationMode: "In-person",
    city: "Miami",
    state: "FL",
    zip: "33136",
    address: "1475 NW 12th Ave",
    phone: "305-555-0151",
    region: "United States",
    bio: "Prototype urology listing for PSA evaluation, urinalysis findings, and uric-acid kidney stone counseling.",
    isPrototypeListing: true,
  },
  {
    id: "demo-rd-rivera",
    name: "Elena Rivera",
    credential: "MS, RDN",
    specialty: "Registered Dietitian",
    careFocuses: ["Blood sugar & metabolic health", "Obesity & weight care", "High blood pressure"],
    consultationMode: "Telehealth",
    city: "Austin",
    state: "TX",
    zip: "78702",
    address: "1200 E 5th St, Virtual Clinic",
    phone: "512-555-0115",
    region: "United States",
    bio: "Prototype nutrition specialist for DASH-aligned, low-glycemic, allergen-safe, and budget-aware meal planning.",
    isPrototypeListing: true,
  },
  // === Expanded Multi-Specialty Prototype Listings ===
  {
    id: "demo-doc-obesity-sanders",
    name: "Dr. Rachel Sanders",
    credential: "MD, DABOM",
    specialty: "Obesity Medicine",
    careFocuses: ["Obesity & weight care", "Blood sugar & metabolic health"],
    consultationMode: "Both",
    city: "Denver",
    state: "CO",
    zip: "80202",
    address: "1700 Lincoln St, Suite 310",
    phone: "303-555-0132",
    region: "United States",
    bio: "Prototype ABOM-certified Obesity Medicine listing covering EOSS staging, visceral fat biology, metabolic labs, and sustainable weight care.",
    isPrototypeListing: true,
  },
  {
    id: "demo-doc-family-nguyen",
    name: "Dr. Kevin Nguyen",
    credential: "MD",
    specialty: "Family Medicine",
    careFocuses: ["Obesity & weight care", "High blood pressure", "Blood sugar & metabolic health"],
    consultationMode: "Both",
    city: "Seattle",
    state: "WA",
    zip: "98101",
    address: "1200 Sixth Ave, Suite 410",
    phone: "206-555-0148",
    region: "United States",
    bio: "Prototype primary care listing for annual preventive exams, immunizations, chronic metabolic care, and specialist coordination.",
    isPrototypeListing: true,
  },
  {
    id: "demo-doc-derm-okafor",
    name: "Dr. Amara Okafor",
    credential: "MD, FAAD",
    specialty: "Dermatology",
    careFocuses: ["Blood sugar & metabolic health", "Obesity & weight care"],
    consultationMode: "Both",
    city: "Atlanta",
    state: "GA",
    zip: "30308",
    address: "550 Peachtree St NE, Suite 600",
    phone: "404-555-0174",
    region: "United States",
    bio: "Prototype dermatology listing for acne, eczema, psoriasis, hair thinning, and metabolic skin markers like acanthosis nigricans.",
    isPrototypeListing: true,
  },
  {
    id: "demo-doc-neuro-morris",
    name: "Dr. Daniel Morris",
    credential: "MD",
    specialty: "Neurology",
    careFocuses: ["Blood sugar & metabolic health", "High blood pressure"],
    consultationMode: "Telehealth",
    city: "Boston",
    state: "MA",
    zip: "02116",
    address: "800 Boylston St, Virtual Neuro",
    phone: "617-555-0181",
    region: "United States",
    bio: "Prototype neurology listing for migraines, peripheral neuropathy (diabetes/B12), vertigo, and stroke prevention.",
    isPrototypeListing: true,
  },
  {
    id: "demo-doc-pulm-sharma",
    name: "Dr. Priya Sharma",
    credential: "MD, FCCP",
    specialty: "Pulmonology",
    careFocuses: ["Obesity & weight care", "High blood pressure"],
    consultationMode: "Both",
    city: "Chicago",
    state: "IL",
    zip: "60601",
    address: "233 N Michigan Ave, Suite 1400",
    phone: "312-555-0196",
    region: "United States",
    bio: "Prototype Pulmonology & Sleep Medicine listing for asthma, chronic cough, snoring, and obstructive sleep apnea (OSA) evaluations.",
    isPrototypeListing: true,
  },
  {
    id: "demo-doc-rheum-goldberg",
    name: "Dr. Aaron Goldberg",
    credential: "MD, FACR",
    specialty: "Rheumatology",
    careFocuses: ["Obesity & weight care"],
    consultationMode: "Both",
    city: "New York",
    state: "NY",
    zip: "10021",
    address: "535 E 70th St, Suite 3B",
    phone: "212-555-0162",
    region: "United States",
    bio: "Prototype rheumatology listing for gout/uric acid, autoimmune arthritis, and persistently elevated ESR/hs-CRP evaluation.",
    isPrototypeListing: true,
  },
  {
    id: "demo-doc-ortho-jackson",
    name: "Dr. Marcus Jackson",
    credential: "MD",
    specialty: "Orthopedics",
    careFocuses: ["Obesity & weight care"],
    consultationMode: "In-person",
    city: "Dallas",
    state: "TX",
    zip: "75201",
    address: "2001 Bryan St, Suite 500",
    phone: "214-555-0140",
    region: "United States",
    bio: "Prototype orthopedic & sports-medicine listing for knee/hip osteoarthritis, back pain, plantar fasciitis, and joint-safe rehab.",
    isPrototypeListing: true,
  },
  {
    id: "demo-doc-obgyn-lopez",
    name: "Dr. Sofia Lopez",
    credential: "MD, FACOG",
    specialty: "OB-GYN",
    careFocuses: ["Obesity & weight care", "Blood sugar & metabolic health"],
    consultationMode: "Both",
    city: "Los Angeles",
    state: "CA",
    zip: "90048",
    address: "8700 Beverly Blvd, Suite 420",
    phone: "310-555-0126",
    region: "United States",
    bio: "Prototype OB-GYN listing for PCOS, irregular cycles, fibroids, menopause metabolic health, and preventive screenings.",
    isPrototypeListing: true,
  },
  {
    id: "demo-doc-psych-bennett",
    name: "Dr. Lauren Bennett",
    credential: "MD",
    specialty: "Psychiatry",
    careFocuses: ["Obesity & weight care"],
    consultationMode: "Telehealth",
    city: "Austin",
    state: "TX",
    zip: "78701",
    address: "401 Congress Ave, Virtual Clinic",
    phone: "512-555-0167",
    region: "United States",
    bio: "Prototype psychiatry & behavioral health listing for anxiety, depression, insomnia (CBT-I), stress, and binge-eating support.",
    isPrototypeListing: true,
  },
  {
    id: "demo-doc-peds-foster",
    name: "Dr. Maya Foster",
    credential: "MD, FAAP",
    specialty: "Pediatrics",
    careFocuses: ["Obesity & weight care"],
    consultationMode: "In-person",
    city: "Miami",
    state: "FL",
    zip: "33131",
    address: "1111 Brickell Ave, Suite 210",
    phone: "305-555-0183",
    region: "United States",
    bio: "Prototype pediatrics listing for child/adolescent growth percentiles, vaccines, nutrition, and family preventive care.",
    isPrototypeListing: true,
  },
  {
    id: "demo-doc-ophth-wong",
    name: "Dr. Eric Wong",
    credential: "MD",
    specialty: "Ophthalmology",
    careFocuses: ["Blood sugar & metabolic health", "High blood pressure"],
    consultationMode: "In-person",
    city: "New York",
    state: "NY",
    zip: "10019",
    address: "150 W 55th St, Suite 700",
    phone: "212-555-0170",
    region: "United States",
    bio: "Prototype ophthalmology listing for annual dilated retinal exams, diabetic/hypertensive retinopathy screening, and eye health.",
    isPrototypeListing: true,
  },
  {
    id: "demo-doc-ent-hassan",
    name: "Dr. Omar Hassan",
    credential: "MD",
    specialty: "ENT",
    careFocuses: ["Obesity & weight care"],
    consultationMode: "In-person",
    city: "Atlanta",
    state: "GA",
    zip: "30309",
    address: "1180 Peachtree St NE, Suite 800",
    phone: "404-555-0192",
    region: "United States",
    bio: "Prototype ENT/otolaryngology listing for sinusitis, ear conditions, vertigo, chronic hoarseness, and snoring/airway evaluations.",
    isPrototypeListing: true,
  },
  {
    id: "demo-doc-allergy-keller",
    name: "Dr. Nina Keller",
    credential: "MD",
    specialty: "Allergy & Immunology",
    careFocuses: ["Obesity & weight care"],
    consultationMode: "Telehealth",
    city: "Denver",
    state: "CO",
    zip: "80206",
    address: "250 Columbine St, Virtual Clinic",
    phone: "303-555-0155",
    region: "United States",
    bio: "Prototype allergy & immunology listing for seasonal/food allergies, hives, asthma triggers, and elevated eosinophils.",
    isPrototypeListing: true,
  },
  {
    id: "demo-doc-id-grant",
    name: "Dr. Samuel Grant",
    credential: "MD, FIDSA",
    specialty: "Infectious Disease",
    careFocuses: ["Blood sugar & metabolic health"],
    consultationMode: "Telehealth",
    city: "Seattle",
    state: "WA",
    zip: "98104",
    address: "901 Fifth Ave, Virtual Clinic",
    phone: "206-555-0118",
    region: "United States",
    bio: "Prototype infectious disease listing for persistent fevers, recurrent infections, hepatitis screening, and travel medicine.",
    isPrototypeListing: true,
  },
];

/**
 * Pure CMS NPPES taxonomy mapper.
 * Returns null for non-practicing students and hospital-only anesthesiology listings
 * so they never appear inside outpatient patient search results.
 */
export function mapNppesTaxonomyToSpecialty(rawDesc: string): string | null {
  const desc = (rawDesc || "").trim();
  if (!desc) return "Internal Medicine";

  // Filter out non-practicing students/trainees & hospital-only anesthesiology
  if (/\bstudent\b.*health\s*care|\bstudent\s+in\s+an\s+organized\b|\banesthesiolog/i.test(desc)) {
    return null;
  }

  if (/\bobesity\s*med/i.test(desc)) return "Obesity Medicine";
  if (/\bfamily\s*med|\bgeneral\s*practice\b/i.test(desc)) return "Family Medicine";
  if (/\bemergency\s*med/i.test(desc)) return "Emergency Medicine";
  if (/\bdermatol/i.test(desc)) return "Dermatology";
  if (/\bneurolog/i.test(desc)) return "Neurology";
  if (/\bpsychiatr|\bbehavioral\s*health/i.test(desc)) return "Psychiatry";
  if (/\borthop[ae]d|\bsports\s*med/i.test(desc)) return "Orthopedics";
  if (/\bobstet|\bgynecol|\bob[\s-]*gyn/i.test(desc)) return "OB-GYN";
  if (/\bpediatric/i.test(desc)) return "Pediatrics";
  if (/\bophthalmol|\boptometr/i.test(desc)) return "Ophthalmology";
  if (/\botolaryng|\bent\b/i.test(desc)) return "ENT";
  if (/\bpulmon|\bsleep\s*med/i.test(desc)) return "Pulmonology";
  if (/\brheumatol/i.test(desc)) return "Rheumatology";
  if (/\ballerg|\bimmunol/i.test(desc)) return "Allergy & Immunology";
  if (/\binfectious\s*disease/i.test(desc)) return "Infectious Disease";
  if (/\bsurgery|\bbariatric|\bsurgical/i.test(desc)) return "General Surgery";
  if (/\bdentist|\bperiodont|\boral\s*health/i.test(desc)) return "Dentistry";
  if (/\bcardio/i.test(desc)) return "Cardiology";
  if (/\bendocrin/i.test(desc)) return "Endocrinology";
  if (/\bgastro/i.test(desc)) return "Gastroenterology";
  if (/\bnephro/i.test(desc)) return "Nephrology";
  if (/\burol/i.test(desc)) return "Urology";
  if (/\boncol/i.test(desc)) return "Oncology";
  if (/\bhematol/i.test(desc)) return "Hematology";
  if (/\bdiet|\bnutritionist/i.test(desc)) return "Registered Dietitian";
  return "Internal Medicine";
}

export interface ProviderSnapshotRecord {
  npi: string;
  name: string;
  credential?: string;
  taxonomies?: Array<{ description?: string }>;
  locations?: Array<{ address_1?: string; city?: string; state?: string; postal_code?: string; telephone_number?: string }>;
  source?: string;
}

export interface ProviderSnapshotFile {
  queries?: Array<{
    query?: { city?: string; state?: string; specialty?: string };
    records?: ProviderSnapshotRecord[];
  }>;
}

export async function loadRegistrySnapshotListings(): Promise<ClinicianListing[]> {
  try {
    const res = await fetch("/data/provider-snapshot.json");
    if (!res.ok) return [];
    const data = (await res.json()) as ProviderSnapshotFile;
    const seen = new Set<string>();
    const out: ClinicianListing[] = [];
    for (const q of data.queries ?? []) {
      const specialty = q.query?.specialty || "Internal Medicine";
      for (const rec of q.records ?? []) {
        if (!rec.npi || seen.has(rec.npi)) continue;
        seen.add(rec.npi);
        const loc = rec.locations?.[0];
        const desc = rec.taxonomies?.[0]?.description || specialty;
        const mappedSpec = mapNppesTaxonomyToSpecialty(desc);
        if (!mappedSpec) continue;
        const zip5 = String(loc?.postal_code || "").replace(/\D/g, "").slice(0, 5);
        out.push({
          id: `npi-${rec.npi}`,
          name: rec.name.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()),
          credential: rec.credential || "",
          specialty: mappedSpec,
          careFocuses:
            mappedSpec === "Cardiology"
              ? ["High blood pressure"]
              : mappedSpec === "Endocrinology"
              ? ["Blood sugar & metabolic health", "Obesity & weight care"]
              : ["Obesity & weight care", "High blood pressure", "Blood sugar & metabolic health"],
          consultationMode: "In-person",
          city: loc?.city || q.query?.city || "",
          state: loc?.state || q.query?.state || "",
          zip: zip5 || undefined,
          address: loc?.address_1 || undefined,
          phone: loc?.telephone_number || undefined,
          region: "CMS NPPES Registry",
          npi: rec.npi,
          bio: `Public CMS NPPES registry listing (${desc}). Not a Mark2 account; confirm credentials & availability directly.`,
          isPrototypeListing: false,
          isRegistrySnapshot: true,
          sourceUrl: rec.source || `https://npiregistry.cms.hhs.gov/provider-view/${rec.npi}`,
        });
      }
    }
    return out;
  } catch {
    return [];
  }
}

export function filterCliniciansByLocationAndCriteria(
  listings: ClinicianListing[],
  opts: {
    search?: string;
    specialty?: string;
    careFocus?: string;
    mode?: string;
    location?: string;
    stateCode?: string;
  }
): ClinicianListing[] {
  const q = (opts.search || "").trim().toLowerCase();
  const locRaw = (opts.location || "").trim();
  const locLower = locRaw.toLowerCase();
  const zipMatch = locRaw.match(/^\d{3,5}$/);
  const stateCode = (opts.stateCode || "").trim().toUpperCase();

  const matches = listings.filter((c) => {
    if (q && !`${c.name} ${c.specialty} ${c.city} ${c.state} ${c.zip || ""} ${c.bio}`.toLowerCase().includes(q)) {
      return false;
    }
    if (opts.specialty && opts.specialty !== "All specialties" && c.specialty !== opts.specialty) {
      return false;
    }
    if (opts.careFocus && opts.careFocus !== "All" && !c.careFocuses.includes(opts.careFocus as ClinicianListing["careFocuses"][number])) {
      return false;
    }
    if (opts.mode && opts.mode !== "All" && c.consultationMode !== opts.mode && c.consultationMode !== "Both") {
      return false;
    }
    if (stateCode && stateCode !== "ALL" && c.state.toUpperCase() !== stateCode) {
      return false;
    }
    if (locRaw) {
      if (zipMatch) {
        const prefix5 = locRaw;
        const prefix3 = locRaw.slice(0, 3);
        const cz = (c.zip || "").replace(/\D/g, "");
        if (!cz) return false;
        return cz.startsWith(prefix5) || (prefix5.length === 5 && cz.startsWith(prefix3));
      }
      if (!`${c.city} ${c.state} ${c.city}, ${c.state} ${c.zip || ""}`.toLowerCase().includes(locLower)) {
        return false;
      }
    }
    return true;
  });

  if (zipMatch) {
    matches.sort((a, b) => {
      const aExact = (a.zip || "").startsWith(locRaw) ? 0 : 1;
      const bExact = (b.zip || "").startsWith(locRaw) ? 0 : 1;
      return aExact - bExact || a.name.localeCompare(b.name);
    });
  }
  return matches;
}

const US_METRO_COORDS: ReadonlyArray<{ city: string; state: string; lat: number; lng: number }> = [
  { city: "New York", state: "NY", lat: 40.7128, lng: -74.006 },
  { city: "Los Angeles", state: "CA", lat: 34.0522, lng: -118.2437 },
  { city: "Chicago", state: "IL", lat: 41.8781, lng: -87.6298 },
  { city: "Houston", state: "TX", lat: 29.7604, lng: -95.3698 },
  { city: "Phoenix", state: "AZ", lat: 33.4484, lng: -112.074 },
  { city: "Philadelphia", state: "PA", lat: 39.9526, lng: -75.1652 },
  { city: "San Antonio", state: "TX", lat: 29.4241, lng: -98.4936 },
  { city: "San Diego", state: "CA", lat: 32.7157, lng: -117.1611 },
  { city: "Dallas", state: "TX", lat: 32.7767, lng: -96.797 },
  { city: "Austin", state: "TX", lat: 30.2672, lng: -97.7431 },
  { city: "San Jose", state: "CA", lat: 37.3382, lng: -121.8863 },
  { city: "San Francisco", state: "CA", lat: 37.7749, lng: -122.4194 },
  { city: "Jacksonville", state: "FL", lat: 30.3322, lng: -81.6557 },
  { city: "Miami", state: "FL", lat: 25.7617, lng: -80.1918 },
  { city: "Tampa", state: "FL", lat: 27.9506, lng: -82.4572 },
  { city: "Orlando", state: "FL", lat: 28.5383, lng: -81.3792 },
  { city: "Boston", state: "MA", lat: 42.3601, lng: -71.0589 },
  { city: "Seattle", state: "WA", lat: 47.6062, lng: -122.3321 },
  { city: "Portland", state: "OR", lat: 45.5152, lng: -122.6784 },
  { city: "Denver", state: "CO", lat: 39.7392, lng: -104.9903 },
  { city: "Atlanta", state: "GA", lat: 33.749, lng: -84.388 },
  { city: "Washington", state: "DC", lat: 38.9072, lng: -77.0369 },
  { city: "Baltimore", state: "MD", lat: 39.2904, lng: -76.6122 },
  { city: "Minneapolis", state: "MN", lat: 44.9778, lng: -93.265 },
  { city: "Detroit", state: "MI", lat: 42.3314, lng: -83.0458 },
  { city: "Nashville", state: "TN", lat: 36.1627, lng: -86.7816 },
  { city: "Las Vegas", state: "NV", lat: 36.1699, lng: -115.1398 },
  { city: "Charlotte", state: "NC", lat: 35.2271, lng: -80.8431 },
  { city: "Raleigh", state: "NC", lat: 35.7796, lng: -78.6382 },
  { city: "Indianapolis", state: "IN", lat: 39.7684, lng: -86.1581 },
  { city: "Columbus", state: "OH", lat: 39.9612, lng: -82.9988 },
  { city: "Cincinnati", state: "OH", lat: 39.1031, lng: -84.512 },
  { city: "Pittsburgh", state: "PA", lat: 40.4406, lng: -79.9959 },
  { city: "St. Louis", state: "MO", lat: 38.627, lng: -90.1994 },
  { city: "Kansas City", state: "MO", lat: 39.0997, lng: -94.5786 },
  { city: "New Orleans", state: "LA", lat: 29.9511, lng: -90.0715 },
  { city: "Salt Lake City", state: "UT", lat: 40.7608, lng: -111.891 },
  { city: "Honolulu", state: "HI", lat: 21.3069, lng: -157.8583 },
  { city: "Anchorage", state: "AK", lat: 61.2181, lng: -149.9003 },
  { city: "San Juan", state: "PR", lat: 18.4655, lng: -66.1057 },
];

function haversineMiles(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 3958.8;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Offline, zero-network coordinate-to-metro lookup strictly inside the browser.
 * Returns null if outside the supported US metro radius (>350 miles).
 */
export function resolveCoordinatesLocally(
  lat: number,
  lng: number
): { city: string; state: string; distanceMiles: number } | null {
  let best: { city: string; state: string; distanceMiles: number } | null = null;
  for (const m of US_METRO_COORDS) {
    const d = haversineMiles(lat, lng, m.lat, m.lng);
    if (!best || d < best.distanceMiles) {
      best = { city: m.city, state: m.state, distanceMiles: Math.round(d) };
    }
  }
  if (!best || best.distanceMiles > 350) return null;
  return best;
}

function inferStateCodeFromQuery(location?: string, explicitState?: string): string | null {
  if (explicitState && explicitState !== "ALL") return explicitState.toUpperCase();
  const loc = (location || "").trim();
  if (!loc) return null;
  const trailing = loc.match(/,\s*([A-Za-z]{2})\b/);
  if (trailing) {
    const code = trailing[1].toUpperCase();
    if (US_EMERGENCY_AREAS.some((a) => a.code === code)) return code;
  }
  const upper = loc.toUpperCase();
  if (upper.length === 2 && US_EMERGENCY_AREAS.some((a) => a.code === upper)) return upper;
  const byName = US_EMERGENCY_AREAS.find(
    (a) => a.kind !== "nationwide" && a.name.toLowerCase() === loc.toLowerCase()
  );
  return byName ? byName.code : null;
}

export interface ClinicianSearchResult {
  listings: ClinicianListing[];
  usedFallback: boolean;
  fallbackReason?: string;
}

/**
 * Runs exact directory filtering and, if a location/ZIP search yields 0 matches,
 * falls back gracefully to same-state matches + nationwide Telehealth specialists.
 */
export function searchCliniciansWithFallback(
  listings: ClinicianListing[],
  opts: {
    search?: string;
    specialty?: string;
    careFocus?: string;
    mode?: string;
    location?: string;
    stateCode?: string;
  }
): ClinicianSearchResult {
  const exact = filterCliniciansByLocationAndCriteria(listings, opts);
  if (exact.length > 0) {
    return { listings: exact, usedFallback: false };
  }

  const hasLocationFilter = Boolean((opts.location || "").trim()) || Boolean(opts.stateCode && opts.stateCode !== "ALL");
  if (!hasLocationFilter) {
    return { listings: [], usedFallback: false };
  }

  const inferredState = inferStateCodeFromQuery(opts.location, opts.stateCode);
  const baseCriteria = {
    search: opts.search,
    specialty: opts.specialty,
    careFocus: opts.careFocus,
    mode: opts.mode,
  };

  const stateMatches = inferredState
    ? filterCliniciansByLocationAndCriteria(listings, { ...baseCriteria, stateCode: inferredState })
    : [];

  const telehealthMatches = listings.filter((c) => {
    if (c.consultationMode !== "Telehealth" && c.consultationMode !== "Both") return false;
    if (opts.specialty && opts.specialty !== "All specialties" && c.specialty !== opts.specialty) return false;
    return true;
  });

  // Broaden telehealth to any telehealth specialist if specialty filter left zero telehealth rows
  const finalTelehealth =
    telehealthMatches.length > 0
      ? telehealthMatches
      : listings.filter((c) => c.consultationMode === "Telehealth" || c.consultationMode === "Both");

  const seen = new Set<string>();
  const combined: ClinicianListing[] = [];
  for (const item of [...stateMatches, ...finalTelehealth]) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    combined.push(item);
  }

  if (combined.length === 0) {
    return { listings: [], usedFallback: false };
  }

  const queryLabel = [opts.location?.trim(), opts.stateCode && opts.stateCode !== "ALL" ? opts.stateCode : null]
    .filter(Boolean)
    .join(", ");
  const reasonParts: string[] = [];
  if (stateMatches.length > 0 && inferredState) {
    reasonParts.push(`${stateMatches.length} same-state match(es) in ${inferredState}`);
  }
  if (finalTelehealth.length > 0) {
    reasonParts.push(`${finalTelehealth.length} nationwide Telehealth option(s)`);
  }

  return {
    listings: combined,
    usedFallback: true,
    fallbackReason: `No exact offline directory match for "${queryLabel}". Showing ${reasonParts.join(" plus ")} instead.`,
  };
}
