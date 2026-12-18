import type { FormResponse, FormSchema, HeyFormWorkspace } from './types';

function daysAgoIso(daysAgo: number, hour = 14, minute = 20): string {
  const d = new Date(Date.now() - daysAgo * 86_400_000);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

export function createStarterWorkspace(): HeyFormWorkspace {
  const npsForm: FormSchema = {
    id: 'frm_nps_feedback',
    title: 'Product Feedback & NPS Survey',
    description:
      'Quarterly customer pulse measuring NPS, product reliability, feature priorities, and follow-up interest.',
    status: 'active',
    themeAccent: '#106BF3',
    thankYouTitle: 'Thank you for helping shape our roadmap!',
    thankYouMessage:
      'Every response goes straight to our product & engineering team. We appreciate your candor.',
    createdAt: daysAgoIso(18, 9, 0),
    updatedAt: daysAgoIso(1, 16, 40),
    fields: [
      {
        id: 'fld_nps_welcome',
        type: 'statement',
        title: 'Tell us how our product is working for your team',
        description:
          'Seven quick questions — takes about 90 seconds. Your candid feedback directly drives next quarter’s roadmap.',
        required: false,
        buttonText: 'Start survey',
      },
      {
        id: 'fld_nps_score',
        type: 'opinion_scale',
        title: 'How likely are you to recommend our workspace to a friend or colleague?',
        description: '1 = Not at all likely, 10 = Extremely likely',
        required: true,
        scaleMin: 1,
        scaleMax: 10,
        scaleLeftLabel: 'Not likely',
        scaleRightLabel: 'Extremely likely',
      },
      {
        id: 'fld_nps_area',
        type: 'multiple_choice',
        title: 'Which part of the product do you rely on most each week?',
        description: 'Choose the workflow that delivers the highest value today.',
        required: true,
        choices: [
          { id: 'ch_area_builder', label: 'Visual Workflow Builder' },
          { id: 'ch_area_analytics', label: 'Live Dashboards & Analytics' },
          { id: 'ch_area_collab', label: 'Team Comments & Reviews' },
          { id: 'ch_area_api', label: 'API & Webhook Integrations' },
        ],
      },
      {
        id: 'fld_nps_rating',
        type: 'rating',
        title: 'How would you rate overall speed and reliability?',
        description: 'Rate from 1 (frequent friction) to 5 (rock solid).',
        required: true,
        ratingMax: 5,
      },
      {
        id: 'fld_nps_features',
        type: 'checkboxes',
        title: 'Which upcoming improvements would help your team most?',
        description: 'Select all that would make a measurable difference.',
        required: false,
        choices: [
          { id: 'ch_feat_offline', label: 'Offline mobile collection mode' },
          { id: 'ch_feat_pdf', label: 'Scheduled PDF executive digests' },
          { id: 'ch_feat_webhooks', label: 'Webhook retry & dead-letter logs' },
          { id: 'ch_feat_rbac', label: 'Granular workspace roles & SSO' },
          { id: 'ch_feat_ai', label: 'Automated theme synthesis on responses' },
        ],
      },
      {
        id: 'fld_nps_comment',
        type: 'long_text',
        title: 'What is one thing we could improve to make your daily workflow smoother?',
        description: 'Be as specific as you like — bugbears, missing shortcuts, or integration ideas.',
        required: false,
        placeholder: 'Share your thoughts...',
      },
      {
        id: 'fld_nps_followup_yn',
        type: 'yes_no',
        title: 'May our product team reach out for a quick 15-minute follow-up chat?',
        description: 'We only reach out when exploring features you requested.',
        required: true,
      },
      {
        id: 'fld_nps_email',
        type: 'email',
        title: 'What is the best email address to reach you?',
        description: 'Only shown if you opted in to a follow-up.',
        required: true,
        placeholder: 'you@company.com',
        displayRule: {
          sourceFieldId: 'fld_nps_followup_yn',
          operator: 'equals',
          value: 'Yes',
        },
      },
    ],
  };

  const workshopForm: FormSchema = {
    id: 'frm_workshop_rsvp',
    title: 'Design Systems Workshop RSVP',
    description:
      'Registration, session track selection, Q&A topics, and studio attendance for our hands-on design systems workshop.',
    status: 'active',
    themeAccent: '#7C3AED',
    thankYouTitle: 'Seat reserved — see you at the workshop!',
    thankYouMessage:
      'We saved your track preference and Q&A topics. Bring your laptop if you want to pair on component tokens.',
    createdAt: daysAgoIso(12, 11, 0),
    updatedAt: daysAgoIso(2, 10, 15),
    fields: [
      {
        id: 'fld_ws_name',
        type: 'short_text',
        title: 'What is your full name?',
        description: 'Used for your workshop badge and workbook.',
        required: true,
        placeholder: 'Alex Rivera',
      },
      {
        id: 'fld_ws_email',
        type: 'email',
        title: 'Where should we send your calendar invite and starter repo?',
        required: true,
        placeholder: 'alex@studio.design',
      },
      {
        id: 'fld_ws_track',
        type: 'multiple_choice',
        title: 'Which hands-on breakout track do you want to join?',
        required: true,
        choices: [
          { id: 'ch_tr_tokens', label: 'Semantic Design Tokens & Theming' },
          { id: 'ch_tr_a11y', label: 'Accessible Keyboard & ARIA Primitives' },
          { id: 'ch_tr_figma', label: 'Figma Variables to Code Automation' },
        ],
      },
      {
        id: 'fld_ws_topics',
        type: 'checkboxes',
        title: 'Which lightning Q&A topics interest you most?',
        required: false,
        choices: [
          { id: 'ch_top_dark', label: 'Multi-theme light/dark architecture' },
          { id: 'ch_top_testing', label: 'Visual regression testing in CI' },
          { id: 'ch_top_versioning', label: 'Package versioning & migration guides' },
        ],
      },
      {
        id: 'fld_ws_date',
        type: 'date',
        title: 'Preferred date for optional 1:1 office hours after the workshop',
        required: false,
      },
      {
        id: 'fld_ws_inperson',
        type: 'yes_no',
        title: 'Will you be attending in person at the downtown studio?',
        description: 'Remote livestream link is included either way.',
        required: true,
      },
      {
        id: 'fld_ws_notes',
        type: 'long_text',
        title: 'Any dietary notes or component challenges you want to workshop live?',
        required: false,
        placeholder: 'Optional notes...',
      },
    ],
  };

  const intakeForm: FormSchema = {
    id: 'frm_client_intake',
    title: 'Client Discovery & Project Intake Form',
    description:
      'Structured pre-kickoff questionnaire capturing client goals, team size, target launch date, and engagement scope.',
    status: 'draft',
    themeAccent: '#0D9488',
    thankYouTitle: 'Discovery brief received!',
    thankYouMessage:
      'We will review your goals and timeline and prepare tailored options for our kickoff call.',
    createdAt: daysAgoIso(6, 15, 0),
    updatedAt: daysAgoIso(0, 11, 30),
    fields: [
      {
        id: 'fld_ci_intro',
        type: 'statement',
        title: 'Tell us about your upcoming project',
        description:
          'Share a quick snapshot of your scope and target timeline so we can come prepared with concrete ideas.',
        required: false,
        buttonText: 'Begin brief',
      },
      {
        id: 'fld_ci_company',
        type: 'short_text',
        title: 'Company or organization name',
        required: true,
        placeholder: 'Acme Labs',
      },
      {
        id: 'fld_ci_email',
        type: 'email',
        title: 'Primary stakeholder email',
        required: true,
        placeholder: 'lead@acmelabs.io',
      },
      {
        id: 'fld_ci_engagement',
        type: 'multiple_choice',
        title: 'What type of engagement are you exploring?',
        required: true,
        choices: [
          { id: 'ch_eng_web', label: 'Brand & Marketing Website Redesign' },
          { id: 'ch_eng_ux', label: 'Product UX Audit & Prototype Sprint' },
          { id: 'ch_eng_app', label: 'Custom Web Application Build' },
          { id: 'ch_eng_retainer', label: 'Ongoing Design & Engineering Retainer' },
        ],
      },
      {
        id: 'fld_ci_teamsize',
        type: 'number',
        title: 'Approximate team size collaborating on this initiative',
        required: false,
        placeholder: 'e.g. 8',
        numberMin: 1,
        numberMax: 5000,
      },
      {
        id: 'fld_ci_launch',
        type: 'date',
        title: 'Target launch or milestone date',
        required: false,
      },
      {
        id: 'fld_ci_urgency',
        type: 'rating',
        title: 'How time-sensitive is this project?',
        description: '1 = Exploratory, 5 = Immediate kickoff needed',
        required: true,
        ratingMax: 5,
      },
      {
        id: 'fld_ci_goals',
        type: 'long_text',
        title: 'Describe your key goals, constraints, and what success looks like',
        required: true,
        placeholder: 'Tell us about your users, metrics, or existing stack...',
      },
    ],
  };

  const npsResponses: FormResponse[] = [
    {
      id: 'resp_nps_01',
      formId: 'frm_nps_feedback',
      submittedAt: daysAgoIso(11, 10, 12),
      completed: true,
      durationSeconds: 94,
      answers: {
        fld_nps_score: 10,
        fld_nps_area: 'Visual Workflow Builder',
        fld_nps_rating: 5,
        fld_nps_features: [
          'Scheduled PDF executive digests',
          'Automated theme synthesis on responses',
        ],
        fld_nps_comment:
          'Keyboard-first editing saved our research ops team hours every week. Scheduled weekly PDF summaries for exec stakeholders would make it unbeatable.',
        fld_nps_followup_yn: 'Yes',
        fld_nps_email: 'maya.chen@northstarlabs.io',
      },
    },
    {
      id: 'resp_nps_02',
      formId: 'frm_nps_feedback',
      submittedAt: daysAgoIso(10, 15, 45),
      completed: true,
      durationSeconds: 112,
      answers: {
        fld_nps_score: 9,
        fld_nps_area: 'Live Dashboards & Analytics',
        fld_nps_rating: 5,
        fld_nps_features: ['Automated theme synthesis on responses', 'Granular workspace roles & SSO'],
        fld_nps_comment:
          'Charts update instantaneously and exporting clean CSVs for quarterly board decks is effortless. Would love role-based view links for clients.',
        fld_nps_followup_yn: 'Yes',
        fld_nps_email: 'daniel.ortiz@brightleaf.co',
      },
    },
    {
      id: 'resp_nps_03',
      formId: 'frm_nps_feedback',
      submittedAt: daysAgoIso(8, 9, 30),
      completed: true,
      durationSeconds: 146,
      answers: {
        fld_nps_score: 6,
        fld_nps_area: 'API & Webhook Integrations',
        fld_nps_rating: 3,
        fld_nps_features: ['Webhook retry & dead-letter logs', 'Granular workspace roles & SSO'],
        fld_nps_comment:
          'When our downstream CRM briefly timed out, we had no retry queue or dead-letter inspector to replay missed webhook payloads.',
        fld_nps_followup_yn: 'Yes',
        fld_nps_email: 'priya.nair@cloudmesh.dev',
      },
    },
    {
      id: 'resp_nps_04',
      formId: 'frm_nps_feedback',
      submittedAt: daysAgoIso(7, 13, 18),
      completed: true,
      durationSeconds: 78,
      answers: {
        fld_nps_score: 8,
        fld_nps_area: 'Visual Workflow Builder',
        fld_nps_rating: 4,
        fld_nps_features: ['Offline mobile collection mode'],
        fld_nps_comment:
          'Super clean builder UI! We run field interviews at trade shows where venue Wi-Fi drops, so offline collection on tablets is our top wish.',
        fld_nps_followup_yn: 'No',
      },
    },
    {
      id: 'resp_nps_05',
      formId: 'frm_nps_feedback',
      submittedAt: daysAgoIso(5, 17, 5),
      completed: true,
      durationSeconds: 88,
      answers: {
        fld_nps_score: 10,
        fld_nps_area: 'Visual Workflow Builder',
        fld_nps_rating: 5,
        fld_nps_features: [
          'Offline mobile collection mode',
          'Automated theme synthesis on responses',
        ],
        fld_nps_comment:
          'Our completion rate jumped from 41% to 74% after switching to one-question-at-a-time conversational flows. Respondents actually enjoy filling these out.',
        fld_nps_followup_yn: 'Yes',
        fld_nps_email: 'hannah.brooks@fieldworkstudio.com',
      },
    },
    {
      id: 'resp_nps_06',
      formId: 'frm_nps_feedback',
      submittedAt: daysAgoIso(4, 11, 52),
      completed: true,
      durationSeconds: 162,
      answers: {
        fld_nps_score: 5,
        fld_nps_area: 'Team Comments & Reviews',
        fld_nps_rating: 3,
        fld_nps_features: ['Granular workspace roles & SSO', 'Scheduled PDF executive digests'],
        fld_nps_comment:
          'Reviewing draft forms across legal and marketing still needs clearer change history and read-only reviewer permissions.',
        fld_nps_followup_yn: 'Yes',
        fld_nps_email: 'tobias.keller@alpinemed.eu',
      },
    },
    {
      id: 'resp_nps_07',
      formId: 'frm_nps_feedback',
      submittedAt: daysAgoIso(2, 14, 40),
      completed: true,
      durationSeconds: 69,
      answers: {
        fld_nps_score: 9,
        fld_nps_area: 'Live Dashboards & Analytics',
        fld_nps_rating: 4,
        fld_nps_features: ['Scheduled PDF executive digests', 'Webhook retry & dead-letter logs'],
        fld_nps_comment:
          'Love the built-in NPS split and per-question bar breakdowns without needing to wire up a separate BI tool.',
        fld_nps_followup_yn: 'No',
      },
    },
    {
      id: 'resp_nps_08',
      formId: 'frm_nps_feedback',
      submittedAt: daysAgoIso(1, 16, 15),
      completed: false,
      durationSeconds: 47,
      answers: {
        fld_nps_score: 8,
        fld_nps_area: 'Visual Workflow Builder',
        fld_nps_rating: 4,
        fld_nps_features: ['Automated theme synthesis on responses'],
        fld_nps_comment: 'Fast and uncluttered interface. Keep the builder snappy!',
        fld_nps_followup_yn: 'No',
      },
    },
  ];

  const workshopResponses: FormResponse[] = [
    {
      id: 'resp_ws_01',
      formId: 'frm_workshop_rsvp',
      submittedAt: daysAgoIso(6, 10, 5),
      completed: true,
      durationSeconds: 64,
      answers: {
        fld_ws_name: 'Elena Rostova',
        fld_ws_email: 'elena@verve.design',
        fld_ws_track: 'Semantic Design Tokens & Theming',
        fld_ws_topics: ['Multi-theme light/dark architecture', 'Package versioning & migration guides'],
        fld_ws_date: '2026-06-18',
        fld_ws_inperson: 'Yes',
        fld_ws_notes: 'Vegetarian lunch if catered; curious about CSS variable fallbacks.',
      },
    },
    {
      id: 'resp_ws_02',
      formId: 'frm_workshop_rsvp',
      submittedAt: daysAgoIso(4, 14, 22),
      completed: true,
      durationSeconds: 82,
      answers: {
        fld_ws_name: 'Marcus Vance',
        fld_ws_email: 'mvance@kinetix.io',
        fld_ws_track: 'Accessible Keyboard & ARIA Primitives',
        fld_ws_topics: ['Visual regression testing in CI'],
        fld_ws_date: '2026-06-19',
        fld_ws_inperson: 'No',
        fld_ws_notes: 'Joining remotely from Austin — hoping to cover combobox focus management.',
      },
    },
    {
      id: 'resp_ws_03',
      formId: 'frm_workshop_rsvp',
      submittedAt: daysAgoIso(2, 9, 48),
      completed: true,
      durationSeconds: 71,
      answers: {
        fld_ws_name: 'Sora Takahashi',
        fld_ws_email: 'sora@ateliergrid.jp',
        fld_ws_track: 'Figma Variables to Code Automation',
        fld_ws_topics: ['Multi-theme light/dark architecture', 'Visual regression testing in CI'],
        fld_ws_date: '2026-06-18',
        fld_ws_inperson: 'Yes',
        fld_ws_notes: 'Excited for the token pipeline demo!',
      },
    },
  ];

  const intakeResponses: FormResponse[] = [
    {
      id: 'resp_ci_01',
      formId: 'frm_client_intake',
      submittedAt: daysAgoIso(3, 16, 10),
      completed: true,
      durationSeconds: 138,
      answers: {
        fld_ci_company: 'Solstice Health',
        fld_ci_email: 'product@solsticehealth.org',
        fld_ci_engagement: 'Product UX Audit & Prototype Sprint',
        fld_ci_teamsize: 12,
        fld_ci_launch: '2026-09-01',
        fld_ci_urgency: 4,
        fld_ci_goals:
          'Streamline clinician onboarding flows and improve patient intake form completion on mobile Safari.',
      },
    },
    {
      id: 'resp_ci_02',
      formId: 'frm_client_intake',
      submittedAt: daysAgoIso(1, 11, 20),
      completed: true,
      durationSeconds: 118,
      answers: {
        fld_ci_company: 'Harbor Logistics',
        fld_ci_email: 'ops@harborfreight.tech',
        fld_ci_engagement: 'Custom Web Application Build',
        fld_ci_teamsize: 6,
        fld_ci_launch: '2026-10-15',
        fld_ci_urgency: 5,
        fld_ci_goals:
          'Build an internal dispatch & carrier feedback portal with local-first offline resilience.',
      },
    },
  ];

  return {
    version: 1,
    themePreference: 'system',
    forms: [npsForm, workshopForm, intakeForm],
    responses: [...npsResponses, ...workshopResponses, ...intakeResponses],
  };
}
