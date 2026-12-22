export interface SummitOrder {
  orderId: string;
  placedAt: string;
  status: "In Transit" | "Delivered" | "Processing" | "Return Requested";
  carrier: string;
  trackingNumber: string;
  eta: string;
  totalUsd: number;
  warehouse: string;
  items: Array<{
    sku: string;
    name: string;
    qty: number;
    unitPriceUsd: number;
  }>;
}

export interface SummitProduct {
  sku: string;
  name: string;
  category: string;
  priceUsd: number;
  stock: number;
  warehouse: string;
  warranty: string;
  specs: string;
}

export interface SummitCustomer {
  id: string;
  name: string;
  email: string;
  role: string;
  company: string;
  planTier: "Enterprise Fleet" | "Growth Outfitter";
  accountManager: string;
  slaResponseHours: number;
  taxExemptId: string;
  preferredWarehouse: string;
  poApprovalLimitUsd: number;
  avatarUrl: string;
  orders: SummitOrder[];
  defaultMemoryMarkdown: string;
  defaultPreferencesMarkdown: string;
}

export const SUMMIT_PRODUCTS: SummitProduct[] = [
  {
    sku: "SM-PACK-65L",
    name: "RidgeLine 65L Expedition Pack",
    category: "Field Packs",
    priceUsd: 289,
    stock: 42,
    warehouse: "Denver West Hub",
    warranty: "Lifetime structural & seam guarantee",
    specs: "65L, 1.48 kg, Dyneema ripstop, IPX6 storm flap",
  },
  {
    sku: "SM-TENT-4S",
    name: "AlpineBase 4-Season Basecamp Tent",
    category: "Shelters",
    priceUsd: 745,
    stock: 14,
    warehouse: "Salt Lake Central",
    warranty: "5-year commercial field warranty",
    specs: "3-person, DAC Featherlite poles, 70mph wind rated",
  },
  {
    sku: "SM-LAMP-900",
    name: "NorthStar 900L USB-C Headlamp (10-Pack)",
    category: "Lighting",
    priceUsd: 490,
    stock: 86,
    warehouse: "Denver West Hub",
    warranty: "3-year battery & housing replacement",
    specs: "900 lumens, cold-weather Li-ion, IP68 waterproof",
  },
  {
    sku: "SM-ROPE-60M",
    name: "GraniteCore 9.8mm Dry Climbing Rope (60m)",
    category: "Rigging & Safety",
    priceUsd: 215,
    stock: 29,
    warehouse: "Seattle Pacific",
    warranty: "UIAA certified; 30-day unopened return",
    specs: "9.8mm UIAA Dry, 8.4 kN impact force, middle mark",
  },
];

export const SUMMIT_CUSTOMERS: SummitCustomer[] = [
  {
    id: "summit_user_maya_lin",
    name: "Maya Lin",
    email: "maya.lin@apexfieldops.example",
    role: "VP of Field Operations",
    company: "Apex Field Ops",
    planTier: "Enterprise Fleet",
    accountManager: "Jordan Patel",
    slaResponseHours: 2,
    taxExemptId: "TX-CO-88412",
    preferredWarehouse: "Denver West Hub",
    poApprovalLimitUsd: 15000,
    avatarUrl:
      "https://api.dicebear.com/9.x/initials/svg?seed=Maya%20Lin&backgroundColor=143d2b&textColor=ffffff",
    orders: [
      {
        orderId: "SS-2026-4812",
        placedAt: "2026-12-18",
        status: "In Transit",
        carrier: "UPS Freight Priority",
        trackingNumber: "1Z999AA10123456784",
        eta: "2026-12-23",
        totalUsd: 4450,
        warehouse: "Denver West Hub",
        items: [
          {
            sku: "SM-TENT-4S",
            name: "AlpineBase 4-Season Basecamp Tent",
            qty: 4,
            unitPriceUsd: 745,
          },
          {
            sku: "SM-LAMP-900",
            name: "NorthStar 900L USB-C Headlamp (10-Pack)",
            qty: 3,
            unitPriceUsd: 490,
          },
        ],
      },
      {
        orderId: "SS-2026-4690",
        placedAt: "2026-12-04",
        status: "Delivered",
        carrier: "FedEx Ground Commercial",
        trackingNumber: "794698765432",
        eta: "2026-12-08",
        totalUsd: 2890,
        warehouse: "Denver West Hub",
        items: [
          {
            sku: "SM-PACK-65L",
            name: "RidgeLine 65L Expedition Pack",
            qty: 10,
            unitPriceUsd: 289,
          },
        ],
      },
    ],
    defaultMemoryMarkdown: `# Maya Lin — Buyer Profile

- **Company:** Apex Field Ops (Enterprise Fleet, 2-hour SLA)
- **Preferred fulfillment hub:** Denver West Hub (always route rush orders here first)
- **Shipping preference:** UPS Freight Priority with liftgate delivery required
- **Billing:** Net-30 invoicing, Tax-Exempt ID \`TX-CO-88412\`, pre-approved PO limit $15,000
- **Communication style:** Concise bullet points with SKU codes and ETAs first
`,
    defaultPreferencesMarkdown: `# Standing Equipment & Packaging Preferences

- Always include weatherproof packing slips on winter expedition shipments.
- Substitute comparable waterproof shells only if stock < 5 units and notify before dispatch.
- Copy \`receiving@apexfieldops.example\` on all RMA replacement labels.
`,
  },
  {
    id: "summit_user_devon_brooks",
    name: "Devon Brooks",
    email: "devon@alpinetrailguides.example",
    role: "Lead Outfitter",
    company: "Alpine Trail Guides",
    planTier: "Growth Outfitter",
    accountManager: "Hannah Reyes",
    slaResponseHours: 8,
    taxExemptId: "TX-WA-33910",
    preferredWarehouse: "Seattle Pacific",
    poApprovalLimitUsd: 5000,
    avatarUrl:
      "https://api.dicebear.com/9.x/initials/svg?seed=Devon%20Brooks&backgroundColor=b45309&textColor=ffffff",
    orders: [
      {
        orderId: "SS-2026-4839",
        placedAt: "2026-12-19",
        status: "Return Requested",
        carrier: "USPS Priority Commercial",
        trackingNumber: "9405511899562019442100",
        eta: "2026-12-21",
        totalUsd: 1290,
        warehouse: "Seattle Pacific",
        items: [
          {
            sku: "SM-ROPE-60M",
            name: "GraniteCore 9.8mm Dry Climbing Rope (60m)",
            qty: 6,
            unitPriceUsd: 215,
          },
        ],
      },
    ],
    defaultMemoryMarkdown: `# Devon Brooks — Buyer Profile

- **Company:** Alpine Trail Guides (Growth Outfitter, 8-hour SLA)
- **Preferred fulfillment hub:** Seattle Pacific
- **Shipping preference:** Ground consolidated shipments on Tuesdays and Thursdays
- **Billing:** Corporate card on file, PO limit $5,000
- **Focus:** Guided climbing & Pacific Northwest backcountry gear
`,
    defaultPreferencesMarkdown: `# Outfitter Preferences

- Needs UIAA certification PDFs attached for all rope and harness shipments.
- Prefers eco-minimal cardboard packaging with no plastic air pillows.
`,
  },
];

export function getSummitCustomer(personaId?: string | null): SummitCustomer {
  if (!personaId) return SUMMIT_CUSTOMERS[0]!;
  return (
    SUMMIT_CUSTOMERS.find(
      (c) => c.id === personaId || c.name.toLowerCase() === personaId.toLowerCase()
    ) ?? SUMMIT_CUSTOMERS[0]!
  );
}

export function buildServerSessionContext(customer: SummitCustomer) {
  return {
    tenant: "Summit Supply",
    user: {
      id: customer.id,
      name: customer.name,
      email: customer.email,
      role: customer.role,
      company: customer.company,
      planTier: customer.planTier,
      accountManager: customer.accountManager,
      slaResponseHours: customer.slaResponseHours,
      taxExemptId: customer.taxExemptId,
      preferredWarehouse: customer.preferredWarehouse,
      poApprovalLimitUsd: customer.poApprovalLimitUsd,
    },
    recentOrders: customer.orders.map((order) => ({
      orderId: order.orderId,
      status: order.status,
      placedAt: order.placedAt,
      carrier: order.carrier,
      trackingNumber: order.trackingNumber,
      eta: order.eta,
      totalUsd: order.totalUsd,
      warehouse: order.warehouse,
      items: order.items,
    })),
  };
}
