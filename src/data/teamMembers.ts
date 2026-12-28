export interface TeamMember {
  id: string;
  name: string;
  institution: string;
  country: string;
  major: string;
  logo: string;
  logoAlt: string;
  accent: 'vku' | 'jnu' | 'kmutnb';
}

export interface PartnerLogo {
  id: string;
  name: string;
  src: string;
  row: 'universities' | 'sponsors';
}

export const TEAM_MEMBERS: TeamMember[] = [
  {
    id: 'nguyen-quang-huy',
    name: 'Nguyen Quang Huy',
    institution: 'VKU',
    country: 'Vietnam',
    major: 'AI & Data Science · Backend & System Architect',
    logo: 'logos/vku.svg',
    logoAlt: 'Vietnam-Korea University of ICT (VKU)',
    accent: 'vku',
  },
  {
    id: 'dao-nguyen-nguyen-khang',
    name: 'Dao Nguyen Nguyen Khang',
    institution: 'VKU',
    country: 'Vietnam',
    major: 'Information Technology · Frontend & UI',
    logo: 'logos/vku.svg',
    logoAlt: 'Vietnam-Korea University of ICT (VKU)',
    accent: 'vku',
  },
  {
    id: 'jnu-member',
    name: 'JNU Member',
    institution: 'JNU',
    country: 'South Korea',
    major: 'Cold-Chain & Jeju Grid Research',
    logo: 'logos/jnu.svg',
    logoAlt: 'Jeju National University (JNU)',
    accent: 'jnu',
  },
  {
    id: 'kmutnb-member-1',
    name: 'KMUTNB Member 01',
    institution: 'KMUTNB',
    country: 'Thailand',
    major: 'Energy Technology & Operations',
    logo: 'logos/kmutnb-seal.png',
    logoAlt: "King Mongkut's University of Technology North Bangkok (KMUTNB)",
    accent: 'kmutnb',
  },
  {
    id: 'kmutnb-member-2',
    name: 'KMUTNB Member 02',
    institution: 'KMUTNB',
    country: 'Thailand',
    major: 'Data Science & Sustainability',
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
    row: 'universities',
  },
  {
    id: 'jnu',
    name: 'Jeju National University (JNU)',
    src: 'logos/jnu.svg',
    row: 'universities',
  },
  {
    id: 'kmutnb',
    name: "King Mongkut's University of Technology North Bangkok (KMUTNB)",
    src: 'logos/kmutnb-seal.png',
    row: 'universities',
  },
  {
    id: 'devplus',
    name: 'Dev Plus',
    src: 'logos/devplus.png',
    row: 'sponsors',
  },
  {
    id: 'sw-korea',
    name: 'SW Korea, Software Education Innovation Center',
    src: 'logos/sw-korea.png',
    row: 'sponsors',
  },
  {
    id: 'jeju-glocal',
    name: 'Jeju Glocal University Project',
    src: 'logos/jeju-glocal.png',
    row: 'sponsors',
  },
  {
    id: 'ai-convergence',
    name: 'Center for AI Convergence',
    src: 'logos/ai-convergence.png',
    row: 'sponsors',
  },
];
