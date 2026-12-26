/** Exact About Us text from the quotation PDF (page 2). New templates start with this text. */
export const DEFAULT_ABOUT_US = `Vernoxy Media is a strategic digital solutions and technology-led marketing agency focused on enabling brands to build a strong and scalable digital presence. We design and deliver integrated solutions across website design & development, custom ERP systems, performance marketing, social media management, content production, and branding. By combining strategic thinking, creative execution, and data-driven insights, we help organizations achieve measurable growth in an evolving digital ecosystem`;

/** Exact Our Major Services text from the quotation PDF (pages 2-3). New templates start with this text. */
export const DEFAULT_MAJOR_SERVICES = `• Website Design, Architecture, Development & Custom ERP Solutions
Providing end-to-end website design and development services with a strong focus on scalable architecture and custom ERP/admin panel solutions. Our systems are engineered to support complex business workflows, real-time data management, role-based access control, and seamless automation aligned with organizational objectives.

• Custom ERP Modules & Admin Panel Engineering
Designing and developing modular, extensible ERP components and admin dashboards tailored to specific operational needs such as pricing control, inventory management, booking systems, reporting, and analytics. Any additional modules or feature enhancements are scoped, evaluated, and delivered based on defined business requirements.

• System Integration & Data Synchronization
Implementing secure integrations between websites, ERP platforms, and third-party systems including booking engines, CRMs, payment gateways, APIs, and legacy systems to ensure real-time data synchronization, accuracy, and system reliability.

• UI/UX Engineering & Graphic Design
Delivering structured UI/UX design supported by professional graphic design services, including brand identity development, digital creatives, marketing collaterals, banners, and visual assets in alignment with corporate brand guidelines.

• SEO-Optimized & High-Performance Web Solutions
Applying technical SEO methodologies, optimized website structures, performance tuning, and security best practices to improve search engine visibility, page speed, and overall user experience.

• Social Media Marketing & Digital Brand Management
Executing strategic social media marketing initiatives across platforms such as Instagram, Facebook, LinkedIn, and others, including content planning, creative design, reel/video production, audience engagement, and performance analytics.

• Performance Marketing & Conversion Optimization
Managing data-driven digital advertising campaigns across Google, Meta, and other platforms with a focus on lead generation, conversion optimization, audience targeting, and measurable ROI.

• Content Production & Media Solutions
Producing high-quality corporate and promotional content including brand films, product shoots, drone videography, motion graphics, and digital media assets for websites and marketing channels.

• Technical Consultation & Digital Transformation Strategy
Providing comprehensive requirement analysis, system architecture planning, process optimization, and long-term digital transformation strategies to support scalable and sustainable business growth.`;

export const DEFAULT_SIGNATURE_BLOCK = `Yours Faithfully,
**Vernoxy Media**
**9054682018**`;

export interface QuotationTemplateItem {
  item_id: number;
  template_id: number;
  sr_no: number;
  service_name: string;
  description: string | null;
  key_features: string | null;
  unit: string | null;
  amount: number | null;
  amount_note: string | null;
  sort_order: number;
}

export interface QuotationTemplateSummary {
  template_id: number;
  name: string;
  service_type: string;
  title: string;
  is_active: boolean;
  item_count: number;
  created_at: Date;
  updated_at: Date | null;
}

export interface QuotationTemplate extends QuotationTemplateSummary {
  about_us: string;
  major_services: string;
  system_overview: string | null;
  key_highlights: string | null;
  objective: string | null;
  terms_and_conditions: string | null;
  signature_block: string | null;
  items: QuotationTemplateItem[];
}
