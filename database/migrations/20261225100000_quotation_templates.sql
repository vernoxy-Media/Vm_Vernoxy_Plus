-- migrate:up

-- Quotation Template Master: reusable quotation templates for Sales.
-- Overview fields (system_overview, key_highlights, objective) are stored separately
-- so future quotations can replace or extend them from a linked project.
CREATE TABLE quotation_templates (
    template_id          SERIAL PRIMARY KEY,
    name                 VARCHAR(200) NOT NULL,
    service_type         VARCHAR(150) NOT NULL,
    title                VARCHAR(250) NOT NULL,
    about_us             TEXT         NOT NULL,
    major_services       TEXT         NOT NULL,
    system_overview      TEXT,
    key_highlights       TEXT,
    objective            TEXT,
    terms_and_conditions TEXT,
    signature_block      TEXT,
    is_active            BOOLEAN      NOT NULL DEFAULT true,
    created_at           TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by           INT REFERENCES employees(emp_id),
    updated_at           TIMESTAMPTZ,
    updated_by           INT REFERENCES employees(emp_id),
    deleted_at           TIMESTAMPTZ,
    deleted_by           INT REFERENCES employees(emp_id),
    CONSTRAINT chk_quotation_templates_name CHECK (btrim(name) <> ''),
    CONSTRAINT chk_quotation_templates_service_type CHECK (btrim(service_type) <> ''),
    CONSTRAINT chk_quotation_templates_title CHECK (btrim(title) <> '')
);

CREATE INDEX idx_quotation_templates_active
    ON quotation_templates (is_active)
    WHERE deleted_at IS NULL;

CREATE TABLE quotation_template_items (
    item_id       SERIAL PRIMARY KEY,
    template_id   INT          NOT NULL REFERENCES quotation_templates(template_id) ON DELETE CASCADE,
    sr_no         INT          NOT NULL,
    service_name  VARCHAR(200) NOT NULL,
    description   TEXT,
    key_features  TEXT,
    unit          VARCHAR(60),
    amount        NUMERIC(12, 2),
    amount_note   VARCHAR(120),
    sort_order    INT          NOT NULL,
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by    INT REFERENCES employees(emp_id),
    updated_at    TIMESTAMPTZ,
    updated_by    INT REFERENCES employees(emp_id),
    deleted_at    TIMESTAMPTZ,
    deleted_by    INT REFERENCES employees(emp_id),
    CONSTRAINT chk_quotation_template_items_name CHECK (btrim(service_name) <> ''),
    CONSTRAINT chk_quotation_template_items_sr_no CHECK (sr_no > 0),
    CONSTRAINT chk_quotation_template_items_sort_order CHECK (sort_order >= 0),
    CONSTRAINT chk_quotation_template_items_amount CHECK (amount IS NULL OR amount >= 0)
);

CREATE INDEX idx_quotation_template_items_template
    ON quotation_template_items (template_id, sort_order)
    WHERE deleted_at IS NULL;

-- Seed initial template from PDF: "Student Teacher Data Management System"
WITH inserted_template AS (
    INSERT INTO quotation_templates (
        name,
        service_type,
        title,
        about_us,
        major_services,
        system_overview,
        key_highlights,
        objective,
        terms_and_conditions,
        signature_block,
        is_active
    )
    VALUES (
        'Student Teacher Data Management System',
        'Custom Software / ERP / CRM',
        'Quotation For Student & Teacher Management System',
        $about_us$Vernoxy Media is a strategic digital solutions and technology-led marketing agency focused on enabling brands to build a strong and scalable digital presence. We design and deliver integrated solutions across website design & development, custom ERP systems, performance marketing, social media management, content production, and branding. By combining strategic thinking, creative execution, and data-driven insights, we help organizations achieve measurable growth in an evolving digital ecosystem$about_us$,
        $major_services$• Website Design, Architecture, Development & Custom ERP Solutions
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
Providing comprehensive requirement analysis, system architecture planning, process optimization, and long-term digital transformation strategies to support scalable and sustainable business growth.$major_services$,
        $overview$The proposed Student & Teacher Management System will be a centralized digital platform designed to manage, organize, and monitor student and teacher information efficiently.

The system will provide a multi-user environment where authorized users can add, update, view, and manage student and teacher records based on their assigned access permissions.

It will maintain comprehensive teacher profiles, including personal details, contact information, joining date, assigned subjects, qualifications, and other relevant employment details. Similarly, student profiles will include student names, contact numbers, personal information, and other academic-related details.

The system will also feature **smart dashboards** providing real-time insights, summarized records, and key statistics related to student and teacher data, enabling management to monitor information and make informed decisions.$overview$,
        $highlights$● Centralized Student & Teacher Database
● Multi-User Access and Role-Based Permissions
● Teacher Profile and Subject Management
● Student Information Management
● Smart Dashboards and Data Visualization
● Search, Filter, and Record Management
● Real-Time Data Updates
● Secure and Organized Data Management$highlights$,
        $objective$To simplify student and teacher data management through a centralized, user-friendly platform that improves data accessibility, accuracy, and administrative efficiency.$objective$,
        $terms$**1. Pricing & Taxes:**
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
All client information, data, and branding assets shared during the project will be kept confidential and will not be shared with any third party.$terms$,
        $sig$Yours Faithfully,
**Vernoxy Media**
**9054682018**$sig$,
        true
    )
    RETURNING template_id
)
INSERT INTO quotation_template_items (
    template_id,
    sr_no,
    service_name,
    description,
    key_features,
    unit,
    amount,
    amount_note,
    sort_order
)
SELECT
    t.template_id,
    v.sr_no,
    v.service_name,
    v.description,
    v.key_features,
    v.unit,
    v.amount,
    v.amount_note,
    v.sort_order
FROM inserted_template t
CROSS JOIN (
    VALUES
    (
        1,
        'User & Role Management',
        'Manage multiple system users and control their access to different modules and functionalities based on assigned roles.',
        $kf1$● Create, update, and deactivate user accounts.
● Role-based access control (Admin, Staff, Management, etc.).
● Assign module-wise permissions.
● Manage login credentials and passwords.
● Track user activities and data changes.$kf1$,
        'Each',
        NULL::numeric(12,2),
        NULL::varchar(120),
        1
    ),
    (
        2,
        'Teacher Management',
        'Manage teacher information, employment details, assigned subjects, and other relevant professional records.',
        $kf2$● Add, edit, and manage teacher profiles.
● Personal and contact information.
● Date of joining.
● Qualification and specialization.
● Assigned subjects.
● Assigned classes.
● Employment status (Active, Inactive, Resigned, etc.).
● Search and filter teacher records.
● View individual teacher profiles.$kf2$,
        'Each',
        NULL::numeric(12,2),
        NULL::varchar(120),
        2
    ),
    (
        3,
        'Student Management',
        'Maintain a centralized database of all students, including their personal, contact, and academic information.',
        $kf3$● Add, edit, view, and manage student profiles.
● Student name and contact number.
● Student ID / Enrollment Number.
● Personal and contact details.
● Academic details such as class, grade, and section.
● Student status (Active, Inactive, Transferred, etc.).
● Search, filter, and sort student records.
● View individual student profiles.$kf3$,
        'Each',
        NULL::numeric(12,2),
        NULL::varchar(120),
        3
    ),
    (
        4,
        'Smart Dashboard & Analytics',
        'Provide management with a centralized dashboard displaying important student and teacher statistics and operational insights.',
        $kf4$● Total number of students.
● Total number of teachers.
● Active and inactive student count.
● Active and inactive teacher count.
● Subject-wise teacher distribution.
● Recently added student and teacher records.
● Teacher joining trends.
● Interactive charts and graphical reports.
● Date-wise and category-wise data filters.$kf4$,
        'Each',
        NULL::numeric(12,2),
        'Inclusive',
        4
    ),
    (
        5,
        'System Administration, Search & Reporting',
        'Provide administrators with centralized controls to configure system settings, manage master data, retrieve student and teacher information, and generate reports efficiently.',
        $kf5$● Global search functionality for student and teacher records.
● Advanced search, filters, and sorting options.
● Manage institution details and system configurations.
● Manage master data and system preferences.
● Generate subject-wise teacher reports.
● Teacher joining date and employment status reports.
● Active and inactive student/teacher reports.
● Export reports to Excel/PDF.
● Print and download reports.
● Manage data backup and basic system administration.$kf5$,
        'Each',
        NULL::numeric(12,2),
        NULL::varchar(120),
        5
    ),
    (
        6,
        'Additional Customise panel',
        'Any additional customizations, admin panel modifications, or new feature requirements beyond the scope defined in this proposal will require separate discussion, technical evaluation, and approval. Such requirements will be quoted and charged separately based on the complexity and effort involved and are not included in the current scope of work.',
        NULL,
        'Per Panel',
        NULL::numeric(12,2),
        'As Per Requirement',
        6
    ),
    (
        7,
        'Hosting and Database Charge',
        'Web hosting Charge for one year',
        NULL,
        '01',
        NULL::numeric(12,2),
        'Based on final scope of supply',
        7
    ),
    (
        8,
        'Domain & Email Charge',
        'As Per Actual',
        NULL,
        '01',
        NULL::numeric(12,2),
        'As per actual',
        8
    )
) AS v(sr_no, service_name, description, key_features, unit, amount, amount_note, sort_order);

-- migrate:down

DROP TABLE IF EXISTS quotation_template_items;
DROP TABLE IF EXISTS quotation_templates;
