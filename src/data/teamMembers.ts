export interface TeamMember {
  id: string;
  name: string;
  code: string;
  role: string;
  major: string;
  logo: string;
  logoAlt: string;
  accent: 'vku' | 'jnu' | 'kmutnb';
}

export interface PartnerLogo {
  id: string;
  name: string;
  src: string;
}

export const TEAM_MEMBERS: TeamMember[] = [
  {
    id: 'palinee-jirapastakoon',
    name: 'Palinee Jirapastakoon',
    code: 'KMUTNB · TH',
    role: 'Proposal, Presentation & Cold-Chain Ops',
    major: 'Industrial Business & Logistics Administration',
    logo: 'logos/kmutnb-seal.png',
    logoAlt: "King Mongkut's University of Technology North Bangkok (KMUTNB)",
    accent: 'kmutnb',
  },
  {
    id: 'warayut-khamkhiao',
    name: 'Warayut Khamkhiao',
    code: 'KMUTNB · TH',
    role: 'BMC, Business Viability, Proposal & Slides',
    major: 'Industrial Business Administration & Logistics',
    logo: 'logos/kmutnb-seal.png',
    logoAlt: "King Mongkut's University of Technology North Bangkok (KMUTNB)",
    accent: 'kmutnb',
  },
  {
    id: 'nguyen-quang-huy',
    name: 'Nguyen Quang Huy',
    code: 'VKU · VN',
    role: 'Tech Lead: Frontend, Integration & Coordination',
    major: 'AI & Data Science',
    logo: 'logos/vku.svg',
    logoAlt: 'Vietnam-Korea University of ICT (VKU)',
    accent: 'vku',
  },
  {
    id: 'nguyen-tran-viet-hao',
    name: 'Nguyen Tran Viet Hao',
    code: 'VKU · VN',
    role: 'Tech Lead: Backend, AI Engine & Data Pipeline',
    major: 'AI & Data Science',
    logo: 'logos/vku.svg',
    logoAlt: 'Vietnam-Korea University of ICT (VKU)',
    accent: 'vku',
  },
  {
    id: 'jung-hyeonji',
    name: 'Jung Hyeonji',
    code: 'JNU · KR',
    role: 'Brand, 2D Infographic & Visual Design',
    major: 'Convergence Design',
    logo: 'logos/jnu.svg',
    logoAlt: 'Jeju National University (JNU)',
    accent: 'jnu',
  },
  {
    id: 'lee-seokho',
    name: 'Lee Seokho',
    code: 'JNU · KR',
    role: 'Transport Infrastructure, Critical Review & Q&A',
    major: 'Civil Engineering',
    logo: 'logos/jnu.svg',
    logoAlt: 'Jeju National University (JNU)',
    accent: 'jnu',
  },
];

export const PARTNER_LOGOS: PartnerLogo[] = [
  {
    id: 'vku',
    name: 'Vietnam-Korea University of ICT (VKU)',
    src: 'logos/vku.svg',
  },
  {
    id: 'jnu',
    name: 'Jeju National University (JNU)',
    src: 'logos/jnu.svg',
  },
  {
    id: 'kmutnb',
    name: "King Mongkut's University of Technology North Bangkok (KMUTNB)",
    src: 'logos/kmutnb-seal.png',
  },
  {
    id: 'devplus',
    name: 'Dev Plus',
    src: 'logos/devplus.png',
  },
  {
    id: 'sw-korea',
    name: 'SW Korea, Software Education Innovation Center',
    src: 'logos/sw-korea.png',
  },
  {
    id: 'jeju-glocal',
    name: 'Jeju Glocal University Project',
    src: 'logos/jeju-glocal.png',
  },
  {
    id: 'ai-convergence',
    name: 'Center for AI Convergence',
    src: 'logos/ai-convergence.png',
  },
];
