/**
 * Конфигурация ссылок для поддержки проекта Enal («Поддержать Enal»).
 *
 * Чтобы вставить свои актуальные ссылки, достаточно заменить значения `url`
 * (или отключить ненужную площадку через `enabled: false`).
 * Изменения автоматически отразятся в модальном окне донатов.
 */

export interface DonationPlatformLink {
  id: 'boosty' | 'donationalerts' | 'telegram-tribute' | 'yoomoney';
  name: string;
  subtitle: string;
  url: string;
  badge: string;
  accentHex: string;
  enabled: boolean;
}

export interface DonationConfig {
  projectName: string;
  tagline: string;
  description: string;
  transparencyNote: string;
  links: DonationPlatformLink[];
}

export const DONATION_CONFIG: DonationConfig = {
  projectName: 'Enal',
  tagline: 'Свободный кроссплатформенный музыкальный плеер без подписок и рекламы',
  description:
    'Enal создаётся как независимый проект с открытой модульной архитектурой для ПК и Android. Все потоки и метаданные работают без платных API-ключей. Ваша поддержка помогает развивать мобильную версию, систему плагинов и эквалайзер.',
  transparencyNote: 'Ссылки открываются безопасно во внешнем браузере',
  links: [
    {
      id: 'boosty',
      name: 'Boosty',
      subtitle: 'Ежемесячная подписка или разовый донат на развитие Enal',
      url: 'https://boosty.to/enal-music-placeholder',
      badge: 'Подписка / Донат',
      accentHex: '#F15F2C',
      enabled: true
    },
    {
      id: 'donationalerts',
      name: 'DonationAlerts',
      subtitle: 'Быстрый разовый перевод с сообщением автору',
      url: 'https://www.donationalerts.com/r/enal_music_placeholder',
      badge: 'Разовый перевод',
      accentHex: '#F59E0B',
      enabled: true
    },
    {
      id: 'telegram-tribute',
      name: 'Telegram Tribute',
      subtitle: 'Поддержка прямо внутри Telegram в пару нажатий',
      url: 'https://t.me/tribute/app?startapp=enal_placeholder',
      badge: 'Telegram',
      accentHex: '#38BDF8',
      enabled: true
    },
    {
      id: 'yoomoney',
      name: 'ЮMoney',
      subtitle: 'Прямой перевод картой РФ или через кошелёк ЮMoney',
      url: 'https://yoomoney.ru/to/410010000000000',
      badge: 'Карта РФ / Кошелёк',
      accentHex: '#8B5CF6',
      enabled: true
    }
  ]
};
