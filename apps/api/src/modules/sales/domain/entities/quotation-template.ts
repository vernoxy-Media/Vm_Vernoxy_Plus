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

export const DEFAULT_TERMS_AND_CONDITIONS = `**1. Pricing & Taxes:**
All prices mentioned in this quotation are exclusive of applicable taxes. GST and any other statutory charges will be levied extra, as per prevailing government norms.

**2. Payment Terms:**
● 50% advance is required to begin the project.
● 30% Payment after 1st Design review
● 20% is due on 45th day from the start of the project (kindly note that this is 45 days project)
● Final delivery and deployment will be made only upon full payment.

**3. Project Timeline:**
This is a 45-day project, starting from the date of advance payment and submission of required content by the client.
● Vernoxy Media will deliver the project within this period, provided there are no delays in feedback or content submission from the client.
● Even if there is a delay from the client’s side, the final payment remains due on the 45th day.

**4. Content & Images:**
● Clients must provide accurate and relevant business details, content, and images (if any).
● Where content development and royalty-free image sourcing are included, Vernoxy Media will handle these tasks within the quoted scope.

**5. Domain & Hosting:**
Vernoxy Media provides guidance only for domain and hosting purchases. The actual cost and purchase responsibility lies with the client.

**6. Revisions & Changes:**
This policy ensures that the project is delivered on time and within budget, while still allowing flexibility for necessary adjustments during development.
● **Scope and Minor Revisions:**
The quotation covers the features, modules, and functionalities outlined in the project plan. During development, the client is entitled to 3 rounds of minor revisions per module, including UI adjustments, layout changes, or minor functionality tweaks.
● **Major Changes and Additional Features:**
Requests for modifications outside the original scope, or for additional features, will be treated as change requests. These will be evaluated for impact on timeline, cost, and resources, and a separate quotation will be provided before implementation.
● **Change Requests and Timeline:**
All change requests must be submitted in writing. No changes will be implemented without written client approval. Revisions and change requests may affect the project delivery schedule, and any delays will be communicated and mutually agreed upon.
● **Version Control and Acceptance:**
All changes will be implemented in a controlled environment to ensure stability. Previous versions will be backed up with rollback options available if needed. Final approval of each module or phase will be confirmed by the client after testing; once approved, further changes will be considered additional work

**7. Maintenance & Support:**
Maintenance and support services ensure your ERP system remains reliable, secure, and efficient, with prompt assistance whenever needed
● **Scope of Maintenance:**
The maintenance service includes monitoring, troubleshooting, and ensuring the ERP system operates smoothly. It covers:
● **Bug fixes and error resolution**
Updates to the system to maintain compatibility with supported platforms
Minor improvements and optimizations within the original scope
● **Support Services:**
Dedicated support via email, chat, or project management tool during business hours .Response time for critical issues: **24 hours**
Guidance and assistance for using ERP modules, dashboards, and reports
● **Exclusions:**
Major changes or new feature development beyond the original scope
Customizations requested after project completion
Hardware, third-party software, or network issues outside the ERP system
● **Maintenance Period and Renewal:**
The quotation includes maintenance for **3 months** from the date of deployment
After this period, maintenance and support can be renewed annually at mutually agreed rates
● **Optional Upgrades:**
Future updates or enhancements to the ERP system can be implemented under a separate agreement, ensuring the system stays up-to-date with business requirements and technology improvements

**8. Post-Handover Responsibility:**
● **After the project is handed over and all deliverables are transferred, Vernoxy Media will not be responsible for issues resulting from changes made by the client or any third-party agency/person appointed by the client.**
● This includes, but is not limited to:
⇒ Errors or system malfunctions
⇒ Layout or design breakage
⇒ Security vulnerabilities
⇒ Loss of data due to unauthorized modifications
● Any corrective work required due to such changes will be treated as **out of scope** and will be **charged separately.**

**9. Refund Policy:**
No refund will be processed once the project has been initiated and work is in progress.

**10. Ownership:**
Upon receiving full payment, the client receives complete ownership of the website, including its content and design files. Vernoxy Media reserves the right to display the project in its portfolio.

**11. Confidentiality:**
All client information, data, and branding assets shared during the project will be kept confidential and will not be shared with any third party.`;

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
