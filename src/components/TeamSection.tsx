import { motion, useReducedMotion } from 'framer-motion';
import { TEAM_MEMBERS } from '../data/teamMembers';
import { uiEase } from './motionStyle';

export function TeamSection() {
  const reduced = useReducedMotion();
  const base = import.meta.env.BASE_URL;

  return (
    <section id="overview-team" className="overview-section kvt-roster-section" aria-labelledby="team-title">
      <div className="overview-section-heading">
        <h2 id="team-title">Team 08 · KVT Horizon</h2>
        <span className="kvt-metric kvt-roster-meta">6 members · VKU · JNU · KMUTNB</span>
      </div>

      <div className="kvt-roster-grid">
        {TEAM_MEMBERS.map((member, index) => (
          <motion.article
            key={member.id}
            className="kvt-roster-card"
            initial={reduced ? false : { opacity: 0, y: 10 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{
              duration: reduced ? 0 : 0.28,
              delay: reduced ? 0 : index * 0.05,
              ease: uiEase,
            }}
          >
            <div className="kvt-roster-logo">
              <img src={`${base}${member.logo}`} alt={member.logoAlt} loading="lazy" decoding="async" />
            </div>
            <div className="kvt-roster-copy">
              <h3>{member.name}</h3>
              <p className="kvt-roster-role">{member.role}</p>
              <span className="kvt-roster-major">{member.major}</span>
            </div>
            <span className={`kvt-metric kvt-roster-code accent-${member.accent}`}>
              {member.code}
            </span>
          </motion.article>
        ))}
      </div>
    </section>
  );
}
