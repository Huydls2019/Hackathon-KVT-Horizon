export interface TeamMember {
  id: string;
  name: string;
  code: string;
  role: string;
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
    id: 'nguyen-quang-huy',
    name: 'Nguyen Quang Huy',
    code: 'VKU · VN',
    role: 'Team Lead · Backend, API & System Architect (25AI)',
    logo: 'logos/vku.svg',
    logoAlt: 'Vietnam-Korea University of ICT (VKU)',
    accent: 'vku',
  },
  {
    id: 'dao-nguyen-nguyen-khang',
    name: 'Dao Nguyen Nguyen Khang',
    code: 'VKU · VN',
    role: 'Frontend, 3D & Motion Engineering (25IT1)',
    logo: 'logos/vku.svg',
    logoAlt: 'Vietnam-Korea University of ICT (VKU)',
    accent: 'vku',
  },
  {
    id: 'jeju-national-university',
    name: 'Jeju National University',
    code: 'JNU · KR',
    role: 'Cold-Chain & Jeju Wind-Grid Corridor Partner',
    logo: 'logos/jnu.svg',
    logoAlt: 'Jeju National University (JNU)',
    accent: 'jnu',
  },
  {
    id: 'kmutnb-bangkok',
    name: 'KMUTNB Bangkok',
    code: 'KMUTNB · TH',
    role: 'Energy Systems & Operations Research Partner',
    logo: 'logos/kmutnb-seal.png',
    logoAlt: "King Mongkut's University of Technology North Bangkok (KMUTNB)",
    accent: 'kmutnb',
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
