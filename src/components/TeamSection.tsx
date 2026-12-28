import { motion, useReducedMotion } from 'framer-motion';
import { TEAM_MEMBERS } from '../data/teamMembers';
import { uiEase } from './motionStyle';

export function TeamSection() {
  const reduced = useReducedMotion();
  const base = import.meta.env.BASE_URL;

  return (
    <section id="overview-team" className="overview-section team-section" aria-labelledby="team-title">
      <div className="team-header">
        <h2 id="team-title">
          Meet <em>Team 08</em>
        </h2>
        <p className="team-subtitle">
          Cross-border students across Vietnam, South Korea, and Thailand building low-carbon cold-chain logistics.
        </p>
      </div>

      <div className="team-grid">
        {TEAM_MEMBERS.map((member, index) => (
          <motion.article
            key={member.id}
            className={`team-card accent-${member.accent}`}
            initial={reduced ? false : { opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.15 }}
            transition={{
              duration: reduced ? 0 : 0.32,
              delay: reduced ? 0 : index * 0.055,
              ease: uiEase,
            }}
          >
            <div className="team-logo">
              <img src={`${base}${member.logo}`} alt={member.logoAlt} loading="lazy" decoding="async" />
            </div>
            <span className={`team-inst-pill accent-${member.accent}`}>
              {member.institution}, {member.country}
            </span>
            <h3>{member.name}</h3>
            <p className="team-major">{member.major}</p>
          </motion.article>
        ))}
      </div>
    </section>
  );
}
