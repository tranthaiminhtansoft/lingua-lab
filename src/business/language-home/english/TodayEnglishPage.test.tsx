import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { TodayEnglishPage } from './TodayEnglishPage';
import { getTodayEnglishContext, isTopicVisible } from './content/todayEnglish';
import { BUNDLED_ENGLISH_CONTENT, setActiveEnglishContent } from './content/englishContentStore';

beforeEach(() => {
  localStorage.clear();
  setActiveEnglishContent(BUNDLED_ENGLISH_CONTENT);
  vi.stubEnv('VITE_ENGLISH_CONTENT_URL', 'https://example.com/content.json');
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test('renders Today’s English with available topics', async () => {
  render(
    <MemoryRouter>
      <TodayEnglishPage />
    </MemoryRouter>,
  );

  expect(await screen.findByText(/Hôm nay có các chủ đề này/)).toBeInTheDocument();
  for (const topic of getTodayEnglishContext().topics.filter((topic) => isTopicVisible(topic))) {
    expect(screen.getAllByText(topic.title).length).toBeGreaterThan(0);
  }
});

test('refresh applies a newer content version fetched as JSON', async () => {
  const next = structuredClone(BUNDLED_ENGLISH_CONTENT);
  next.version = '2026.11.22';
  next.updatedAt = '2026-11-22';
  const fetchMock = vi.fn()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue({
      ok: true,
      text: async () => JSON.stringify(next),
    } as Response);
  vi.stubGlobal('fetch', fetchMock);

  render(
    <MemoryRouter>
      <TodayEnglishPage />
    </MemoryRouter>,
  );

  expect(await screen.findByText(/Lỗi dữ liệu|Không tải được bản mới/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Bấm vào đây để lấy dữ liệu mới' }));

  expect(await screen.findByText(/Đã cập nhật nội dung lên bản 2026.11.22/)).toBeInTheDocument();
  expect(screen.getByText(/Bản đang dùng: 2026.11.22/)).toBeInTheDocument();
});

test('Christmas holiday card shows theme styling, decorations, and keeps coming-soon content', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date(2026, 11, 17)); // 2026-12-17: Christmas is coming soon

  render(
    <MemoryRouter>
      <TodayEnglishPage />
    </MemoryRouter>,
  );

  const title = await screen.findByText('Christmas celebration');
  const card = title.closest('button');
  expect(card).not.toBeNull();
  expect(card).toHaveAttribute('data-holiday-theme', 'christmas');
  expect(card?.className).toContain('holiday-theme-christmas');
  expect(card?.className).toContain('holiday-theme');
  expect(card).toHaveTextContent('Giới hạn');
  expect(card).toHaveTextContent('Christmas celebration');
  expect(card).toHaveTextContent('Coming soon · còn 8 ngày');
  expect(card?.querySelector('[data-holiday-decor="christmas"]')).toBeInTheDocument();
  expect(card?.querySelector('[data-holiday-icon="pine-tree"]')).toBeInTheDocument();
  expect(card?.querySelector('[data-holiday-icon="gift-box"]')).toBeInTheDocument();
  expect(card?.querySelector('[data-holiday-icon="snowflake"]')).toBeInTheDocument();

  vi.useRealTimers();
});

test('Tet holiday card shows theme styling, decorations, and keeps coming-soon content', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date(2027, 0, 20)); // 2027-01-20: Tet is coming soon

  render(
    <MemoryRouter>
      <TodayEnglishPage />
    </MemoryRouter>,
  );

  const title = await screen.findByText('Tết Nguyên Đán (Lunar New Year)');
  const card = title.closest('button');
  expect(card).not.toBeNull();
  expect(card).toHaveAttribute('data-holiday-theme', 'tet');
  expect(card?.className).toContain('holiday-theme-tet');
  expect(card?.className).toContain('holiday-theme');
  expect(card).toHaveTextContent('Giới hạn');
  expect(card).toHaveTextContent('Tết Nguyên Đán (Lunar New Year)');
  expect(card).toHaveTextContent('Coming soon · còn');
  expect(card?.querySelector('[data-holiday-decor="tet"]')).toBeInTheDocument();
  expect(card?.querySelector('[data-holiday-icon="mai-flower"]')).toBeInTheDocument();
  expect(card?.querySelector('[data-holiday-icon="red-envelope"]')).toBeInTheDocument();
  expect(card?.querySelector('[data-holiday-icon="lucky-coin"]')).toBeInTheDocument();

  vi.useRealTimers();
});
