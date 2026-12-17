export const profile = {
  first: "Shardul",
  last: "Shinde",
};

const LINKEDIN = "https://www.linkedin.com/in/shardulshinde06/";

// About section copy. Positioned as an AI engineer: lead with what you build, keep the evidence close.
export const about = {
  role: "AI Engineer",
  lede: "I build AI-native software: agents, tools, and the interfaces people use them through.",
  ledeHi: "AI-native software", // the part of the lede drawn in the gradient
  bio: "B.Tech IT student at KJ Somaiya, Mumbai. I work across the stack, from LLM workflows and MCP tooling to React front-ends and real-time 3D, and I like shipping things people can actually use.",
  focus: [
    { title: "Agents & LLM apps", text: "Tool-using agents, MCP servers and AI-assisted workflows with Claude Code and Cursor." },
    { title: "Full-stack product", text: "TypeScript, React and React Native apps, from the data layer to the last pixel." },
    { title: "Interactive & 3D", text: "Real-time graphics with three.js and GLSL, like the portrait on this site." },
  ],
  now: "General Secretary of CSI KJSCE, running hackathons like Gemini HackDay 2.0 for 50+ builders.",
  facts: [
    ["Studying", "B.Tech Information Technology"],
    ["University", "KJ Somaiya School of Engineering"],
    ["Graduating", "May 2028"],
  ],
  stack: ["Claude Code", "MCP", "Cursor", "Antigravity", "TypeScript", "Python", "React", "React Native", "Expo", "three.js", "GLSL", "TanStack Query", "NumPy", "SQL", "C/C++", "Git"],
  links: [
    { label: "Résumé", href: "#" }, // ponytail: add the PDF to public/ (without the phone number) and point here
    { label: "LinkedIn", href: LINKEDIN },
    { label: "Email", href: "mailto:shardulshinde2005@gmail.com" },
  ],
  // slideshow, left of About: photos in public/about/ (1600px max, WebP, metadata stripped).
  // pos: where to centre the crop in the tall frame
  slides: [
    { src: "/about/1.webp", caption: "Speaking at Road to Programming 5.0", pos: "70% center" },
    { src: "/about/2.webp", caption: "Running events with CSI KJSCE", pos: "42% center" },
    { src: "/about/3.webp", caption: "Behind the scenes", pos: "62% center" },
  ],
};

// Sub-pages: one route each (/projects, /internships, ...), linked from the landing nav. href is optional (external link).
export type Entry = { when: string; title: string; org?: string; text: string; points?: string[]; tags?: string[]; href?: string };
export type Page = { slug: string; title: string; blurb: string; items: Entry[]; empty?: string; more?: { label: string; href: string } };

export const pages: Page[] = [
  {
    slug: "projects",
    title: "Projects",
    blurb: "Things I've designed and built.",
    items: [
      {
        when: "June 2026",
        title: "Smart LDQR",
        text: "A merchant-first dynamic QR / POS tablet app supporting NFC, palm-biometric and UPI payment rails on Android.",
        points: [
          "Developed and debugged the palm-biometric authentication flow, integrating the Veinshine SDK on FEITIAN M60 hardware.",
          "Resolved cross-platform React Native / Gradle build issues.",
        ],
        tags: ["React Native", "TypeScript", "Expo", "Android"],
      },
      {
        when: "2026",
        title: "Particle portrait",
        text: "This site. A 3D model of my face drawn as 200,000 particles, with a scroll-driven burst and custom GLSL shaders.",
        tags: ["React", "three.js", "GLSL", "TypeScript"],
      },
    ],
  },
  {
    slug: "internships",
    title: "Internships",
    blurb: "Where I've worked and what I built.",
    items: [
      {
        when: "Jun – Jul 2026",
        title: "Research & Development Intern",
        org: "NPCI",
        text: "National Payments Corporation of India, Mumbai.",
        points: [
          "Designed an interactive knowledge portal explaining post-quantum cryptography and crypto agility to senior banking and fintech stakeholders at NPCI's Global Fintech Festival PQC Experience Centre.",
          "Prototyped a standardised kiosk app combining LDQR and palm-based biometric payments, to replace fragmented merchant kiosk hardware with one unified system.",
        ],
        tags: ["Post-quantum cryptography", "Payments", "React Native"],
      },
      {
        when: "Jun – Jul 2025",
        title: "Corporate Finance & Investment Banking Intern",
        org: "BDO India LLP",
        text: "Mumbai.",
        points: [
          "Built practice financial-model frameworks on the structures of a renewable-energy company and a manufacturing company.",
          "Researched the Indian shipping industry for sector-focused client presentations.",
          "Supported the team with data collection and presentation formatting for client meetings.",
        ],
        tags: ["Financial modelling", "Market research"],
      },
    ],
  },
  {
    slug: "leadership",
    title: "Leadership",
    blurb: "Teams I've led and events I've helped run.",
    items: [
      {
        when: "Jul 2026 – Now",
        title: "General Secretary",
        org: "CSI KJSCE Students Chapter",
        text: "Leading council operations for the 2026–27 term: member communications, event planning and logistics.",
        points: ["Conducted Gemini HackDay 2.0, a hackathon with 50+ participants, from planning and judges to execution."],
      },
      {
        when: "Aug 2025 – Jun 2026",
        title: "Operations Team Member",
        org: "CSI KJSCE Students Chapter",
        text: "Speaker for CSI's Road to Programming on Web3 and blockchain; ran operations for Gemini HackDays (50+ participants).",
      },
      {
        when: "Oct 2024 – May 2025",
        title: "First Year Representative",
        org: "CSI KJSCE Students Chapter",
        text: "Helped organise and run Union Bank's flagship iDEA Hackathon, and covered CSI's Bit by Bit as event photographer.",
      },
      {
        when: "Sep 2024 – Feb 2025",
        title: "Maker Relations",
        org: "Maker Mela, Somaiya Innovation & Impact Festival",
        text: "Invited and coordinated with 100+ startups and makers, and supported them through the exhibition.",
      },
      {
        when: "Jun 2023 – Now",
        title: "Co-Founder & Head",
        org: "Verconor",
        text: "Lead a team of 30+ writers, video editors and creators covering DPS Nerul's events; grew the website past 10,000 views.",
      },
    ],
  },
  {
    slug: "research",
    title: "Research",
    blurb: "Papers, studies and technical deep-dives.",
    items: [],
    empty: "Write-ups are on the way.",
  },
  {
    slug: "posts",
    title: "Posts",
    blurb: "Writing and updates, mostly on LinkedIn.",
    items: [],
    empty: "Posts will be collected here soon.",
    more: { label: "Read on LinkedIn", href: LINKEDIN + "recent-activity/all/" },
  },
];
