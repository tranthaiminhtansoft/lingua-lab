import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { EnglishTopicPage } from './EnglishTopicPage';
import { BUNDLED_ENGLISH_CONTENT, setActiveEnglishContent } from './content/englishContentStore';

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  setActiveEnglishContent(BUNDLED_ENGLISH_CONTENT);
  vi.stubEnv('VITE_ENGLISH_CONTENT_URL', 'https://example.com/content.json');
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test('Christmas topic page applies holiday theme and still shows learning content', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date(2026, 11, 26)); // within Christmas availability window

  const router = createMemoryRouter(
    [{ path: '/english/:topicId', element: <EnglishTopicPage /> }],
    { initialEntries: ['/english/christmas-celebration'] },
  );

  render(<RouterProvider router={router} />);

  expect(await screen.findByRole('heading', { name: 'Christmas celebration' })).toBeInTheDocument();
  const main = screen.getByRole('main');
  expect(main).toHaveAttribute('data-holiday-theme', 'christmas');
  expect(main.className).toContain('holiday-theme-christmas');
  expect(screen.getByText('Christmas theme')).toBeInTheDocument();
  expect(main.querySelector('[data-holiday-decor="christmas"]')).toBeInTheDocument();
  expect(main.querySelector('[data-holiday-icon="pine-tree"]')).toBeInTheDocument();
  expect(screen.getByText('Từ vựng hôm nay')).toBeInTheDocument();
  expect(screen.getByText('Grammar tương ứng')).toBeInTheDocument();
  expect(screen.getAllByText(/Nộp bài/).length).toBeGreaterThan(0);
});

test('Tet topic page applies holiday theme and still shows learning content', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date(2027, 1, 10)); // within Tet availability window

  const router = createMemoryRouter(
    [{ path: '/english/:topicId', element: <EnglishTopicPage /> }],
    { initialEntries: ['/english/tet-lunar-new-year'] },
  );

  render(<RouterProvider router={router} />);

  expect(await screen.findByRole('heading', { name: 'Tết Nguyên Đán (Lunar New Year)' })).toBeInTheDocument();
  const main = screen.getByRole('main');
  expect(main).toHaveAttribute('data-holiday-theme', 'tet');
  expect(main.className).toContain('holiday-theme-tet');
  expect(screen.getByText('Tết theme')).toBeInTheDocument();
  expect(main.querySelector('[data-holiday-decor="tet"]')).toBeInTheDocument();
  expect(main.querySelector('[data-holiday-icon="mai-flower"]')).toBeInTheDocument();
  expect(main.querySelector('[data-holiday-icon="red-envelope"]')).toBeInTheDocument();
  expect(screen.getByText('Từ vựng hôm nay')).toBeInTheDocument();
  expect(screen.getByText('Grammar tương ứng')).toBeInTheDocument();
  expect(screen.getAllByText(/Nộp bài/).length).toBeGreaterThan(0);
});
