import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  checkEnglishContentApi,
  getTodayEnglishContextApi,
  isTopicAvailableApi,
} from './services/englishContentApi';
import type { EnglishContentCheckResult } from './services/englishContentApi';
import type { EnglishTopic, TodayEnglishContext } from './content/todayEnglish';
import { isTopicVisible, daysUntilAvailable, getHolidayTheme } from './content/todayEnglish';
import { getTopicTimeLimit } from './content/todayEnglish';
import { useEnglishContent } from './content/englishContentStore';
import {
  readProgress,
  getTopicProgress,
} from './progress/englishProgress';
import { getTopicProgressKeys } from './content/englishProgressKeys';
import { getSynonymWord } from './content/englishContentFormat';
import { HolidayDecor } from './HolidayDecor';
import './todayEnglish.css';

export function TodayEnglishPage() {
  const navigate = useNavigate();
  const content = useEnglishContent();
  const [context, setContext] = useState<TodayEnglishContext | null>(null);
  const [progress, setProgress] = useState(readProgress);
  const [checkResult, setCheckResult] = useState<EnglishContentCheckResult | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [today, setToday] = useState(() => new Date());
  const [selectedTopic, setSelectedTopic] = useState<EnglishTopic | null>(null);
  const [lastCheckedAt, setLastCheckedAt] = useState(() => new Date());
  const [frequencyFilter, setFrequencyFilter] = useState<string>('all');
  const [showContentModal, setShowContentModal] = useState(false);
  const [contentMaxHeight, setContentMaxHeight] = useState<number | undefined>(undefined);
  const [contentOverflowing, setContentOverflowing] = useState(false);
  const contextRef = useRef<HTMLElement | null>(null);
  const refreshRef = useRef<HTMLElement | null>(null);
  const refreshBodyRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    void checkEnglishContentApi().then((result) => {
      if (active) setCheckResult(result);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    // Refresh content when the local date changes so a topic never stays “Coming soon”
    // after its availableFrom date has passed.
    const checkDate = () => setToday((current) => {
      const now = new Date();
      return current.toDateString() === now.toDateString() ? current : now;
    });
    const interval = window.setInterval(checkDate, 30_000);
    window.addEventListener('focus', checkDate);
    document.addEventListener('visibilitychange', checkDate);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', checkDate);
      document.removeEventListener('visibilitychange', checkDate);
    };
  }, []);

  useEffect(() => {
    void getTodayEnglishContextApi(today, content).then(setContext);
  }, [today, content]);

  // A new day starts with a fresh progress slate.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setProgress(readProgress());
  }, [today]);

  const synonymWords = useMemo(
    () => (content.synonyms ?? []).map((item) => getSynonymWord(item.term)).filter(Boolean),
    [content.synonyms],
  );

  useEffect(() => {
    const left = contextRef.current;
    const right = refreshRef.current;
    const body = refreshBodyRef.current;
    if (!left || !right || !body) return;

    const update = () => {
      const stacked = window.innerWidth <= 734;
      if (stacked) {
        setContentMaxHeight(undefined);
        setContentOverflowing(false);
        return;
      }
      const leftHeight = left.getBoundingClientRect().height;
      if (leftHeight <= 0) return;
      // Measure full aside height with body unclamped.
      const prevMax = body.style.maxHeight;
      const prevOverflow = body.style.overflow;
      body.style.maxHeight = 'none';
      body.style.overflow = 'visible';
      const fullAside = right.getBoundingClientRect().height;
      const fullBody = body.getBoundingClientRect().height;
      body.style.maxHeight = prevMax;
      body.style.overflow = prevOverflow;
      const over = fullAside > leftHeight + 8;
      const nonBody = fullAside - fullBody;
      const maxBody = Math.max(120, Math.floor(leftHeight - nonBody - 16));
      setContentOverflowing(over);
      setContentMaxHeight(over ? maxBody : undefined);
    };

    update();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update);
      return () => window.removeEventListener('resize', update);
    }
    const observer = new ResizeObserver(() => update());
    observer.observe(left);
    observer.observe(right);
    window.addEventListener('resize', update);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [context, checkResult, isChecking, lastCheckedAt]);

  const availableTopicIds = useMemo(
    () => context?.topics.filter((topic) => isTopicAvailableApi(topic, today)).map((topic) => topic.id) ?? [],
    [context, today],
  );

  const overallProgress = useMemo(() => {
    if (availableTopicIds.length === 0) return 0;
    const completed = availableTopicIds.filter((id) => progress.topics[id]?.completed).length;
    return Math.round((completed / availableTopicIds.length) * 100);
  }, [progress, availableTopicIds]);

  function handleSelectTopic(topic: EnglishTopic) {
    if (!isTopicAvailableApi(topic, today)) {
      window.alert('Chủ đề này đang Coming soon và sẽ mở từ ' + topic.startDate + '.');
      return;
    }
    setSelectedTopic(topic);
  }

  function startSelectedTopic() {
    if (!selectedTopic) return;
    const limitMinutes = getTopicTimeLimit(selectedTopic);
    if (limitMinutes > 0) {
      sessionStorage.setItem(`english-timer-${selectedTopic.id}`, String(Date.now() + limitMinutes * 60 * 1000));
    } else {
      sessionStorage.removeItem(`english-timer-${selectedTopic.id}`);
    }
    const target = selectedTopic;
    setSelectedTopic(null);
    navigate(`/english/${target.id}`);
  }

  async function handleRefresh() {
    setIsChecking(true);
    try {
      Object.keys(sessionStorage)
        .filter((k) => k.startsWith('english-timer-') || k.startsWith('english-dialogue-session-'))
        .forEach((k) => sessionStorage.removeItem(k));
    } catch { /* ignore */ }
    const result = await checkEnglishContentApi({ force: true });
    setCheckResult(result);
    setLastCheckedAt(new Date());
    setIsChecking(false);
  }

  if (!context) {
    return <main className="english-today-page"><p>Đang tải English hôm nay…</p></main>;
  }

  return (
    <main className="english-today-page">
      <div className="english-today-topbar">
        <div className="english-today-crumb">English <span aria-hidden="true">/</span> <b>Today’s English</b></div>
        <div className="english-today-tag">Daily English</div>
      </div>

      <section className="english-today-hero">
        <article ref={contextRef} className="english-today-card english-today-context">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <span style={{ fontWeight: 700, fontSize: 14, color: '#18253a' }}>Tiến độ</span>
            <div className="english-donut" aria-label={`Tiến độ ${overallProgress}%`}>
              <svg viewBox="0 0 42 42" width="72" height="72">
                <circle cx="21" cy="21" r="18" fill="none" stroke="#e7e5de" strokeWidth="4" />
                <circle
                  cx="21" cy="21" r="18" fill="none"
                  stroke={overallProgress >= 85 ? '#2f7a55' : overallProgress >= 50 ? '#b7791f' : '#c0392b'}
                  strokeWidth="4" strokeLinecap="round"
                  strokeDasharray={`${(overallProgress / 100) * 113.1} 113.1`}
                  transform="rotate(-90 21 21)"
                />
                <text x="21" y="24" textAnchor="middle" fontSize="11" fontWeight="700" fill="#18253a">
                  {overallProgress}%
                </text>
              </svg>
            </div>
          </div>
          <div className="english-progress-note">
            <div className="english-progress-rules">
              <strong>Quy tắc</strong>
              <ul>
                <li>Mở trang sẽ tự kiểm tra dữ liệu mới.</li>
                <li>Luyện trung thực, cố đạt mức xanh lá cho chủ đề đang học.</li>
                <li>Chỉ đạt 100% khi tất cả chủ đề đạt xanh lá (&gt;= 85%).</li>
              </ul>
            </div>
            <div className="english-progress-rules">
              <strong>Tiêu chí đánh giá</strong>
              <div className="english-criteria-list">
                <div className="english-criteria-row">
                  <TopicProgressRing progress={0} id="criteria-0" size={44} />
                  <div className="english-criteria-text">
                    <div className="english-criteria-label"><strong>0%</strong> · Chưa bắt đầu</div>
                    <div className="english-criteria-desc">Vòng tròn rỗng, chưa có mốc.</div>
                  </div>
                  <span className="english-criteria-status is-none">—</span>
                </div>
                <div className="english-criteria-row">
                  <TopicProgressRing progress={25} id="criteria-25" size={44} />
                  <div className="english-criteria-text">
                    <div className="english-criteria-label"><span className="score-low">1–49%</span> · Đang làm</div>
                    <div className="english-criteria-desc">Màu đỏ dâng từ đáy lên.</div>
                  </div>
                  <span className="english-criteria-status is-fail">CHƯA ĐẠT</span>
                </div>
                <div className="english-criteria-row">
                  <TopicProgressRing progress={65} id="criteria-65" size={44} />
                  <div className="english-criteria-text">
                    <div className="english-criteria-label"><span className="score-mid">50–84%</span> · Gần đạt</div>
                    <div className="english-criteria-desc">Màu vàng/cam dâng từ đáy lên.</div>
                  </div>
                  <span className="english-criteria-status is-fail">CHƯA ĐẠT</span>
                </div>
                <div className="english-criteria-row">
                  <TopicProgressRing progress={100} id="criteria-100" size={44} />
                  <div className="english-criteria-text">
                    <div className="english-criteria-label"><span className="score-high">85–100%</span> · Đạt xanh</div>
                    <div className="english-criteria-desc">Màu xanh lá dâng đầy; hiện băng rôn ĐẠT.</div>
                  </div>
                  <span className="english-criteria-status is-pass">ĐẠT</span>
                </div>
              </div>
            </div>
          </div>
        </article>
        <aside
          ref={refreshRef}
          className={`english-today-card english-today-refresh${contentOverflowing ? ' is-clamped' : ''}`}
        >
          <div
            ref={refreshBodyRef}
            className="english-content-panel-body"
            style={contentOverflowing && contentMaxHeight ? { maxHeight: Math.max(120, contentMaxHeight - 120), overflow: 'hidden' } : undefined}
          >
            <h2>Dữ liệu nội dung</h2>
            <p>Bản đang dùng: {content.version} · cập nhật {content.updatedAt}</p>
            <p aria-live="polite" style={{ color: checkResult?.status === 'fallback' ? '#d32f2f' : 'inherit' }}>
              {describeCheckResult(checkResult, isChecking)}
            </p>
            {(checkResult?.errors?.length ?? 0) > 0 && (
              <div className="english-content-issues is-error" aria-live="polite">
                <strong>Chi tiết lỗi</strong>
                <ul>
                  {checkResult!.errors!.map((error, index) => <li key={`${error}-${index}`}>{error}</li>)}
                </ul>
              </div>
            )}
            {(checkResult?.warnings?.length ?? 0) > 0 && (
              <div className="english-content-issues is-warning" aria-live="polite">
                <strong>Cảnh báo</strong>
                <ul>
                  {checkResult!.warnings!.map((warning, index) => <li key={`${warning}-${index}`}>{warning}</li>)}
                </ul>
              </div>
            )}
            {(checkResult?.changes?.length ?? 0) > 0 && (
              <div className="english-content-changes" aria-live="polite">
                <strong>Chi tiết thay đổi</strong>
                <ul>
                  {checkResult!.changes!.map((change, index) => <li key={`${change}-${index}`}>{change}</li>)}
                </ul>
              </div>
            )}
            <p className="english-content-checked-at">Kiểm tra lúc {lastCheckedAt.toLocaleTimeString('vi-VN')}</p>
          </div>
          {!contentOverflowing && (
            <button
              className="english-today-button secondary"
              type="button"
              disabled={isChecking}
              onClick={() => void handleRefresh()}
            >
              {isChecking ? 'Đang kiểm tra…' : 'Bấm vào đây để lấy dữ liệu mới'}
            </button>
          )}
          {contentOverflowing && (
            <div className="english-content-more">
              <button type="button" className="english-content-more-button" onClick={() => setShowContentModal(true)}>
                Xem thêm
              </button>
            </div>
          )}
        </aside>
      </section>

      <section className="english-today-section">
        <div className="english-today-section-head">
          <h2>Hôm nay có các chủ đề này. Bạn muốn chọn chủ đề nào để học?</h2>
        </div>
        {(() => {
          const visibleTopics = context.topics.filter((topic) => isTopicVisible(topic, today));
          const frequencies = Array.from(new Set(visibleTopics.map((topic) => topic.frequency as string)));
          const activeFilter = frequencyFilter !== 'all' && !frequencies.includes(frequencyFilter) ? 'all' : frequencyFilter;
          const filteredTopics = activeFilter === 'all'
            ? visibleTopics
            : visibleTopics.filter((topic) => topic.frequency === activeFilter);
          return (
            <>
              <div className="english-topic-filters" aria-label="Lọc chủ đề theo tần suất">
                <button
                  type="button"
                  className={`english-topic-filter${activeFilter === 'all' ? ' active' : ''}`}
                  onClick={() => setFrequencyFilter('all')}
                >
                  Tất cả
                </button>
                {frequencies.map((frequency) => (
                  <button
                    key={frequency}
                    type="button"
                    className={`english-topic-filter${activeFilter === frequency ? ' active' : ''}`}
                    onClick={() => setFrequencyFilter(frequency)}
                  >
                    {frequencyLabel(frequency)}
                  </button>
                ))}
              </div>
              <div className="english-today-topic-grid">
                {filteredTopics.map((topic) => {
            const available = isTopicAvailableApi(topic, today);
            const keys = getTopicProgressKeys(topic, synonymWords);
            const tp = getTopicProgress(progress, topic.id, keys.vocabTerms, keys.grammarExamples, keys.dialogueSentences);
            const holidayTheme = getHolidayTheme(topic);
            return (
              <div key={topic.id} className="english-today-topic-wrap">
                <button
                  type="button"
                  className={`english-today-topic${available ? '' : ' coming'}${holidayTheme ? ` holiday-theme holiday-theme-${holidayTheme}` : ''}`}
                  data-holiday-theme={holidayTheme ?? undefined}
                  onClick={() => handleSelectTopic(topic)}
                  disabled={!available}
                >
                  {holidayTheme && <HolidayDecor theme={holidayTheme} />}
                  {!available && (
                    <div className="english-topic-coming-ribbon-clip" aria-hidden="true">
                      <div className="english-topic-coming-ribbon">
                        <span>COMING SOON</span>
                      </div>
                    </div>
                  )}
                  {available && tp.completed && (
                    <div className="english-topic-pass-corner" aria-label="Đạt">ĐẠT</div>
                  )}
                  <div className="english-topic-card-head">
                    <span className={`english-today-badge ${available ? 'available' : 'coming'}`}>
                      {frequencyLabel(topic.frequency)}
                    </span>
                  </div>
                  <div className="english-topic-card-body">
                    <h3 className="english-today-topic-title">{topic.title}</h3>
                    <p className="english-today-topic-desc">{topic.description}</p>
                    {!available && (
                      <p className="english-topic-coming-note">Coming soon · còn {daysUntilAvailable(topic, today)} ngày</p>
                    )}
                  </div>
                  <div className="english-topic-card-footer">
                    <div className="english-topic-status">
                      {available && !tp.completed && tp.progress > 0 && (
                        <span className="english-topic-stamp" aria-label="Chưa đạt">CHƯA ĐẠT</span>
                      )}
                    </div>
                    {available && <TopicProgressRing progress={tp.progress} id={`topic-${topic.id}`} />}
                  </div>
                </button>
              </div>
            );
          })}
              </div>
            </>
          );
        })()}
      </section>

      {selectedTopic && (
        <div className="english-timer-modal-backdrop">
          <div className="english-timer-modal" role="dialog" aria-modal="true">
            <h2>{selectedTopic.title}</h2>
            <p>{selectedTopic.description}</p>
            <div className="english-timer-modal-time">
              ⏱ Thời gian làm bài: <strong>{getTopicTimeLimit(selectedTopic) === 0 ? 'Không giới hạn' : `${getTopicTimeLimit(selectedTopic)} phút`}</strong>
            </div>
            <p style={{ fontSize: 12, color: '#697382' }}>
              Hoàn thành tất cả từ vựng, ngữ pháp và hội thoại trước khi hết giờ.
            </p>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
              <button className="english-today-button ghost" type="button" onClick={() => setSelectedTopic(null)}>
                Huỷ
              </button>
              <button className="english-today-button" type="button" onClick={startSelectedTopic}>
                Bắt đầu làm bài
              </button>
            </div>
          </div>
        </div>
      )}

      {showContentModal && (
        <div className="english-timer-modal-backdrop" onClick={() => setShowContentModal(false)}>
          <div className="english-timer-modal english-content-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h2>Dữ liệu nội dung</h2>
            <p>Bản đang dùng: {content.version} · cập nhật {content.updatedAt}</p>
            <p style={{ color: checkResult?.status === 'fallback' ? '#d32f2f' : 'inherit' }}>
              {describeCheckResult(checkResult, isChecking)}
            </p>
            <div className="english-content-modal-body">
              {(checkResult?.errors?.length ?? 0) > 0 && (
                <div className="english-content-issues is-error">
                  <strong>Chi tiết lỗi</strong>
                  <ul>
                    {checkResult!.errors!.map((error, index) => <li key={`${error}-${index}`}>{error}</li>)}
                  </ul>
                </div>
              )}
              {(checkResult?.warnings?.length ?? 0) > 0 && (
                <div className="english-content-issues is-warning">
                  <strong>Cảnh báo</strong>
                  <ul>
                    {checkResult!.warnings!.map((warning, index) => <li key={`${warning}-${index}`}>{warning}</li>)}
                  </ul>
                </div>
              )}
              {(checkResult?.changes?.length ?? 0) > 0 && (
                <div className="english-content-changes">
                  <strong>Chi tiết thay đổi</strong>
                  <ul>
                    {checkResult!.changes!.map((change, index) => <li key={`${change}-${index}`}>{change}</li>)}
                  </ul>
                </div>
              )}
              <p className="english-content-checked-at">Kiểm tra lúc {lastCheckedAt.toLocaleTimeString('vi-VN')}</p>
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
              <button className="english-today-button secondary" type="button" disabled={isChecking} onClick={() => void handleRefresh()}>
                {isChecking ? 'Đang kiểm tra…' : 'Bấm vào đây để lấy dữ liệu mới'}
              </button>
              <button className="english-today-button" type="button" onClick={() => setShowContentModal(false)}>Đóng</button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

function describeCheckResult(
  result: EnglishContentCheckResult | null,
  isChecking: boolean,
): string {
  if (isChecking || result === null) return 'Đang kiểm tra bản mới…';
  switch (result.status) {
    case 'updated':
      return `Đã cập nhật nội dung lên bản ${result.version}.`;
    case 'current':
      return 'Không có gì để cập nhật.';
    case 'fallback':
      if (result.errors && result.errors.length > 0) {
        return `Lỗi dữ liệu: không thể dùng bản mới, đang dùng bản đóng gói sẵn.`;
      }
      return 'Không tải được bản mới. Đang dùng bản đóng gói sẵn.';
    case 'skipped':
      return 'Vừa kiểm tra gần đây. Bấm để kiểm tra lại ngay.';
  }
}

function scoreClass(score: number): string {
  if (score >= 85) return 'score-high';
  if (score >= 50) return 'score-mid';
  return 'score-low';
}

function progressColor(progress: number): string {
  const p = Math.max(0, Math.min(100, progress));
  const mix = (from: [number, number, number], to: [number, number, number], t: number) =>
    `rgb(${Math.round(from[0] + (to[0] - from[0]) * t)}, ${Math.round(from[1] + (to[1] - from[1]) * t)}, ${Math.round(from[2] + (to[2] - from[2]) * t)})`;
  if (p <= 50) return mix([239, 68, 68], [245, 158, 11], p / 50);
  return mix([245, 158, 11], [34, 197, 94], (p - 50) / 50);
}

function TopicProgressRing({ progress, size = 52, id }: { progress: number; size?: number; id: string }) {
  const safeProgress = Math.max(0, Math.min(100, Math.round(progress)));
  const clipId = `fill-${id.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
  return (
    <div className={`english-topic-progress-ring ${scoreClass(safeProgress)}`} aria-label={`Tiến độ ${safeProgress}%`}>
      <svg viewBox="0 0 36 36" width={size} height={size}>
        {safeProgress > 0 && (
          <defs>
            <clipPath id={clipId}>
              <rect x="0" y={36 - (36 * safeProgress) / 100} width="36" height={(36 * safeProgress) / 100} />
            </clipPath>
          </defs>
        )}
        <circle cx="18" cy="18" r="15.5" fill="#f6f4ef" stroke="#e7e5de" strokeWidth="2.5" />
        {safeProgress > 0 && (
          <>
            <circle
              cx="18"
              cy="18"
              r="15.5"
              fill={progressColor(safeProgress)}
              clipPath={`url(#${clipId})`}
              opacity="0.35"
            />
            <circle
              cx="18" cy="18" r="15.5" fill="none"
              stroke={progressColor(safeProgress)}
              strokeWidth="2.8" strokeLinecap="round"
              strokeDasharray={`${(safeProgress / 100) * 97.4} 97.4`}
              transform="rotate(-90 18 18)"
            />
          </>
        )}
        <text x="18" y="21" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#18253a">
          {safeProgress}%
        </text>
      </svg>
    </div>
  );
}

function frequencyLabel(frequency: string): string {
  const labels: Record<string, string> = {
    daily: 'Hằng ngày',
    everyWeekend: 'Cuối tuần',
    everyMon: 'Thứ 2',
    everyTue: 'Thứ 3',
    everyWed: 'Thứ 4',
    everyThu: 'Thứ 5',
    everyFri: 'Thứ 6',
    everySat: 'Thứ 7',
    everySun: 'Chủ nhật',
    limitedTime: 'Giới hạn',
  };
  return labels[frequency] ?? frequency;
}
