// All site copy lives here. Anything in [square brackets] is a placeholder: replace it with your real details.

export const profile = {
  first: "Shardul",
  last: "Shinde",
};

export type SectionId = "work" | "about" | "skills" | "contact";

// order = position around the bust: top, right, bottom, left (and the pill-nav order)
export const sections: { id: SectionId; label: string; teaser: string; title: string }[] = [
  { id: "work", label: "Work", teaser: "Selected projects", title: "Selected work" },
  { id: "about", label: "About", teaser: "Who I am", title: "About" },
  { id: "skills", label: "Skills", teaser: "What I work with", title: "Skills" },
  { id: "contact", label: "Contact", teaser: "Get in touch", title: "Contact" },
];

// Projects: candidates you listed, pending your confirmation before publishing. Nothing below is invented:
// every unknown (status, stack, year, links, problem/build/result) is a [bracketed placeholder].
// cover: optional image path in /public (e.g. "/covers/soc.jpg"); without one the card draws a gradient fallback.
export type Project = {
  title: string;
  initials: string;
  status: string; // e.g. LIVE / PROTOTYPE / HACKATHON
  outcome: string; // one line
  tags: string[];
  year: string;
  href: string; // "#" = no link yet
  cover?: string;
  problem: string;
  built: string;
  result: string; // leave as a placeholder until you have a real, verifiable outcome
};

// first project is the featured card
export const work: Project[] = [
  {
    title: "AI SOC triage agent",
    initials: "SOC",
    status: "[Status]",
    outcome: "AI agent for security-alert triage and threat detection. [Confirm one-line outcome]",
    tags: ["[Stack]", "[Stack]", "[Stack]"],
    year: "[Year]",
    href: "#",
    problem: "[Problem: what made alert triage slow or noisy]",
    built: "[What I built: agent design, data sources, how it decides]",
    result: "[Result: placeholder until a real outcome is supplied]",
  },
  {
    title: "GlobalSend",
    initials: "GS",
    status: "[Status]",
    outcome: "Peer-to-peer file transfer. [Confirm one-line outcome]",
    tags: ["[Stack]", "[Stack]"],
    year: "[Year]",
    href: "#",
    problem: "[Problem]",
    built: "[What I built]",
    result: "[Result: placeholder]",
  },
  {
    title: "Offline payments, onchain settlement",
    initials: "OP",
    status: "Hackathon",
    outcome: "Offline payments that settle onchain. Built at ETHGlobal Mumbai. [Confirm outcome]",
    tags: ["[Stack]", "[Stack]"],
    year: "[Year]",
    href: "#",
    problem: "[Problem]",
    built: "[What I built]",
    result: "[Result: placeholder]",
  },
  {
    title: "Vyapaar AI",
    initials: "VA",
    status: "[Status]",
    outcome: "Merchant growth copilot, built for Paytm Build AI. [Confirm outcome]",
    tags: ["[Stack]", "[Stack]"],
    year: "[Year]",
    href: "#",
    problem: "[Problem]",
    built: "[What I built]",
    result: "[Result: placeholder]",
  },
];

export const about = {
  paragraphs: [
    "[Paragraph one: who you are and what you build. Two or three sentences.]",
    "[Paragraph two: how you work, what you care about, what you're looking for next.]",
  ],
  facts: [
    { label: "Location", value: "[City, Country]" },
    { label: "Focus", value: "[Current focus]" },
    { label: "Role", value: "Forward Deployed Engineer" },
  ],
};

export const skills: { group: string; items: string[] }[] = [
  { group: "AI / agents", items: ["[Skill]", "[Skill]", "[Skill]"] },
  { group: "Web3", items: ["[Skill]", "[Skill]", "[Skill]"] },
  { group: "Full-stack", items: ["[Skill]", "[Skill]", "[Skill]"] },
  { group: "Tools", items: ["[Skill]", "[Skill]", "[Skill]"] },
];

// "#" placeholders: replace with your real links
export const contact = {
  email: "[you@example.com]",
  links: [
    { label: "GitHub", href: "#" },
    { label: "LinkedIn", href: "#" },
  ],
};
