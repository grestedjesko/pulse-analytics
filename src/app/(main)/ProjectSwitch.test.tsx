import { beforeEach, expect, test, vi } from 'vitest';
import { render, screen } from '@/test/render';
import { ProjectSwitch } from './ProjectSwitch';

const mockPush = vi.fn();
const mockRenderUrl = vi.fn((path: string) => path);
const mockUseNavigation = vi.fn();
const mockUseAccessibleWebsites = vi.fn();

vi.mock('@/components/hooks', () => ({
  useNavigation: () => mockUseNavigation(),
  useWebsiteQuery: () => ({ data: { name: 'Demo' } }),
}));

vi.mock('@/app/(main)/websites/useAccessibleWebsites', () => ({
  useAccessibleWebsites: () => mockUseAccessibleWebsites(),
}));

vi.mock('@/components/input/WebsiteSelect', () => ({
  WebsiteSelect: ({ onChange }: { onChange: (value: string | number | null) => void }) => (
    <>
      <button type="button" onClick={() => onChange(null)}>
        clear website
      </button>
      <button type="button" onClick={() => onChange('website-2')}>
        select website
      </button>
    </>
  ),
}));

beforeEach(() => {
  mockPush.mockReset();
  mockRenderUrl.mockClear();
  mockUseAccessibleWebsites.mockReturnValue({ count: 2 });
  mockUseNavigation.mockReturnValue({
    websiteId: 'website-1',
    teamId: undefined,
    router: {
      push: mockPush,
    },
    renderUrl: mockRenderUrl,
  });
});

test('shows the name instead of a select when there is only one website', () => {
  mockUseAccessibleWebsites.mockReturnValue({ count: 1 });

  render(<ProjectSwitch />);

  expect(screen.getByText('Demo')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'select website' })).toBeNull();
});

test('does not navigate when the website select emits null', async () => {
  const { user } = render(<ProjectSwitch />);

  await user.click(screen.getByRole('button', { name: 'clear website' }));

  expect(mockRenderUrl).not.toHaveBeenCalled();
  expect(mockPush).not.toHaveBeenCalled();
});

test('navigates when the website select emits a website id', async () => {
  const { user } = render(<ProjectSwitch />);

  await user.click(screen.getByRole('button', { name: 'select website' }));

  expect(mockRenderUrl).toHaveBeenCalledWith('/websites/website-2', false);
  expect(mockPush).toHaveBeenCalledWith('/websites/website-2');
});
