import MaterialIcon from './MaterialIcon';
import SocialLogo from './SocialLogo';


const LINKS = [
  {
    key: 'telegram',
    title: 'ТГ-канал (мёртвый)',
    url: 'https://t.me/nonfeature',
    icon: <MaterialIcon name="send" />,
  },
  {
    key: 'github',
    title: 'Орга на гитхабе',
    url: 'https://github.com/nonFeature',
    icon: <MaterialIcon name="corporate_fare" />,
  },
];

export default function CommunitySection() {
  return (
    <section className="section-pane-container contact-section" aria-labelledby="contact-heading">
      <div className="contact-heading-group">
        <h1 id="contact-heading" className="section-heading contact-heading">Ссылки</h1>
      </div>
      <div className="contact-list-surface">
        <ul className="contact-list" aria-label="Ссылки">
          {LINKS.map((item) => (
            <li key={item.key}>
              <a className={`contact-link contact-link-${item.key}`} href={item.url} target="_blank" rel="noopener noreferrer">
                <span className="contact-link-icon">{item.icon}</span>
                <span className="contact-link-body">
                  <span className="contact-link-label">{item.title}</span>
                  <span className="contact-link-description">{item.url}</span>
                </span>
                <MaterialIcon name="arrow" className="contact-link-arrow" />
              </a>
            </li>
          ))}
        </ul>

      </div>
      <div className="social-logo-stage" aria-hidden="true">
        <SocialLogo />
      </div>
    </section>
  );
}
