import React from 'react';
import { Send, ExternalLink } from 'lucide-react';
import svyazImg from '../assets/svyaz.jpg';

const GithubIcon = ({ size = 22 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4"/>
    <path d="M9 18c-4.51 2-5-2-7-2"/>
  </svg>
);

export default function CommunitySection() {
  const links = [
    {
      key: 'telegram',
      title: 'ТГ-канал (мёртвый)',
      url: 'https://t.me/nonfeature',
      icon: <Send size={22} className="icon-gold" />,
    },
    {
      key: 'github',
      title: 'Орга на гитхабе',
      url: 'https://github.com/nonFeature',
      icon: <GithubIcon size={22} />,
    }
  ];

  return (
    <div className="section-pane-container">
      <div className="section-content-card glass-panel">
        {/* Header */}
        <div className="contact-header">
          <h1 className="contact-title">Ссылки</h1>
        </div>

        {/* Links List */}
        <div className="links-list">
          {links.map((item) => (
            <a
              key={item.key}
              href={item.url}
              target="_blank"
              rel="noreferrer"
              className="link-item"
            >
              <div className="link-icon-box">
                {item.icon}
              </div>
              <div className="link-text-box">
                <span className="link-title">{item.title}</span>
                <span className="link-url">{item.url.replace(/^https?:\/\//, '')}</span>
              </div>
              <ExternalLink size={16} className="link-arrow" />
            </a>
          ))}
        </div>

        {/* Visual / Media Container */}
      </div>

      <style>{`
        .section-pane-container {
          width: 100%;
          max-width: 1400px;
          margin: 0 auto;
        }

        .section-content-card {
          padding: 40px;
          border-radius: var(--md-sys-shape-corner-l);
          display: flex;
          flex-direction: column;
          gap: 28px;
        }

        .contact-header {
          text-align: left;
        }

        .contact-title {
          font-family: 'Google Sans', sans-serif;
          font-size: 2.2rem;
          font-weight: 700;
          color: var(--md-sys-color-on-surface);
          line-height: 1.2;
        }

        .links-list {
          display: flex;
          flex-direction: column;
          gap: 12px;
        }

        .link-item {
          display: flex;
          align-items: center;
          gap: 14px;
          padding: 14px 18px;
          border-radius: var(--md-sys-shape-corner-m);
          background-color: var(--md-sys-color-surface-container);
          border: 1px solid var(--md-sys-color-outline-variant);
          text-decoration: none;
          color: inherit;
          transition: background-color 0.15s ease, border-color 0.15s ease;
        }

        .link-item:hover {
          background-color: var(--md-sys-color-surface-container-high);
          border-color: var(--md-sys-color-outline);
        }

        .link-icon-box {
          width: 36px;
          height: 36px;
          border-radius: var(--md-sys-shape-corner-s);
          background-color: var(--md-sys-color-primary-container);
          display: flex;
          align-items: center;
          justify-content: center;
          color: var(--color-gold);
          flex-shrink: 0;
        }

        .icon-gold {
          color: var(--color-gold);
        }

        .link-text-box {
          display: flex;
          align-items: center;
          gap: 12px;
          flex: 1;
          min-width: 0;
          flex-wrap: wrap;
        }

        .link-title {
          font-family: 'Google Sans', sans-serif;
          font-size: 1rem;
          font-weight: 600;
          color: var(--md-sys-color-on-surface);
        }

        .link-url {
          font-family: 'Feature Mono', monospace;
          font-size: 0.88rem;
          color: var(--color-gold);
          opacity: 0.9;
        }

        .link-arrow {
          color: var(--md-sys-color-on-surface-variant);
          flex-shrink: 0;
        }

        .meme-banner {
          display: flex;
          align-items: center;
          gap: 24px;
          padding: 20px 24px;
          border-radius: var(--md-sys-shape-corner-m);
          background-color: var(--md-sys-color-surface-container-low);
          border: 1px solid var(--md-sys-color-outline-variant);
        }

        .meme-img-wrapper {
          flex-shrink: 0;
        }

        .rounded-svyaz-img {
          width: 110px;
          height: 110px;
          border-radius: 16px;
          box-shadow: 0 4px 16px rgba(0, 0, 0, 0.35);
          border: 1px solid var(--md-sys-color-outline-variant);
          object-fit: cover;
          display: block;
        }

        .meme-text {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }

        .meme-text h3 {
          font-family: 'Google Sans', sans-serif;
          font-size: 1.2rem;
          font-weight: 600;
          color: var(--md-sys-color-on-surface);
        }

        .meme-text p {
          font-size: 0.92rem;
          color: var(--md-sys-color-on-surface-variant);
          line-height: 1.5;
        }

        @media (max-width: 768px) {
          .section-content-card {
            padding: 24px 16px;
          }

          .contact-title {
            font-size: 1.8rem;
          }

          .link-item {
            padding: 12px 14px;
          }

          .link-text-box {
            gap: 4px;
            flex-direction: column;
            align-items: flex-start;
          }

          .meme-banner {
            flex-direction: column;
            text-align: center;
            padding: 20px 16px;
          }

          .rounded-svyaz-img {
            width: 100px;
            height: 100px;
          }
        }
      `}</style>
    </div>
  );
}
