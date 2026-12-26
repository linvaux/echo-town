import { useState } from 'react';
import type { CropId, Snapshot } from '../../shared/types';
import { CROPS, CROP_BY_ID, nextUnlockCost } from '../../shared/farming';
import { api } from '../api';
import { CropArt } from './CropArt';
import { ModalShell } from './Modals';

interface Props {
  snapshot: Snapshot;
  onClose: () => void;
  onSnapshot: (snapshot: Snapshot) => void;
  onToast: (text: string, kind?: 'info' | 'error') => void;
}

/**
 * 小满的小院: the Stardew-like retention loop. Plant → water → sleep → harvest
 * → sell → buy better seeds → unlock the next raised bed → fill the crop almanac.
 */
export function GardenModal({ snapshot, onClose, onSnapshot, onToast }: Props) {
  const garden = snapshot.player.garden;
  const [busy, setBusy] = useState<string | null>(null);

  async function act(key: string, request: () => ReturnType<typeof api.gardenWater>): Promise<void> {
    if (busy) return;
    setBusy(key);
    try {
      const result = await request();
      onSnapshot(result.snapshot);
      if (result.message) onToast(result.message);
    } catch (error) {
      onToast(error instanceof Error ? error.message : String(error), 'error');
    } finally {
      setBusy(null);
    }
  }

  const plots = [...garden.plots].sort((a, b) => a.index - b.index);
  const unlockedCount = plots.filter((plot) => plot.unlocked).length;
  const readyCount = plots.filter((plot) => {
    if (!plot.unlocked || !plot.cropId) return false;
    return plot.stage >= CROP_BY_ID[plot.cropId].growDays;
  }).length;
  const hasThirsty = plots.some((plot) => {
    if (!plot.unlocked || !plot.cropId || plot.watered) return false;
    return plot.stage < CROP_BY_ID[plot.cropId].growDays;
  });
  const rainTonight = snapshot.weather === 'rain';
  const willBeReady = plots.filter((plot) => {
    if (!plot.unlocked || !plot.cropId) return false;
    const crop = CROP_BY_ID[plot.cropId];
    if (plot.stage >= crop.growDays) return false;
    return (plot.watered || rainTonight) && plot.stage + 1 >= crop.growDays;
  }).length;
  const nextCost = nextUnlockCost(garden);
  const nextLockedId = plots.find((plot) => !plot.unlocked)?.id;
  const availableSeeds = CROPS.filter((crop) => (garden.seeds[crop.id] ?? 0) > 0);
  const totalSeeds = CROPS.reduce((sum, crop) => sum + (garden.seeds[crop.id] ?? 0), 0);
  const produceKinds = CROPS.filter((crop) => (garden.produce[crop.id] ?? 0) > 0);
  const discovered = CROPS.filter((crop) => (garden.harvestCount[crop.id] ?? 0) > 0);
  const basketValue = CROPS.reduce((sum, crop) => sum + (garden.produce[crop.id] ?? 0) * crop.sellPrice, 0);
  const goals = [
    { done: garden.totalPlanted >= 1, text: '播下第一颗种子' },
    { done: garden.totalHarvested >= 1, text: '收获第一份收成' },
    { done: garden.totalEarned >= 1, text: '卖出第一篮收成' },
    { done: discovered.length >= CROPS.length, text: '集齐四种作物图鉴' },
    { done: unlockedCount >= plots.length, text: '把六块菜畦全部开垦' },
  ];
  const order = garden.order;
  const orderCrop = order ? CROP_BY_ID[order.cropId] : null;
  const orderHave = order ? garden.produce[order.cropId] ?? 0 : 0;
  const orderReward = order && orderCrop ? orderCrop.sellPrice * order.quantity + order.bonus : 0;

  return (
    <ModalShell onClose={onClose} className="garden-modal">
      <div className="garden-heading">
        <div>
          <div className="modal-kicker">THE LITTLE GARDEN · 小满的小院</div>
          <h2 className="modal-title">把日子种进土里</h2>
          <p className="garden-subtitle">
            播种，浇水，好好睡一觉。后院不大，但每一片新绿都会记得你。
          </p>
        </div>
        <div className={`garden-forecast ${rainTonight ? 'is-rain' : ''}`}>
          <span className="garden-forecast-icon">{rainTonight ? '🌧' : readyCount > 0 ? '🧺' : '☀'}</span>
          <div>
            <strong>
              {rainTonight
                ? '今晚有雨，老天会替你浇水'
                : readyCount > 0
                  ? `有 ${readyCount} 块菜畦成熟了`
                  : willBeReady > 0
                    ? `明早会有 ${willBeReady} 块菜畦成熟`
                    : '今天的泥土香香的'}
            </strong>
            <small>
              {rainTonight
                ? '菜畦会自己喝饱，安心睡吧。'
                : hasThirsty
                  ? '别忘了给还没喝水的菜苗浇水。'
                  : '种下去，浇点水，剩下的交给夜晚。'}
            </small>
          </div>
        </div>
      </div>

      <div className="garden-stats">
        <div>
          <span>金币</span>
          <strong>🪙 {snapshot.player.coins}</strong>
        </div>
        <div>
          <span>菜畦</span>
          <strong>🌱 {unlockedCount}/{plots.length}</strong>
        </div>
        <div>
          <span>已收获</span>
          <strong>🧺 {garden.totalHarvested} 份</strong>
        </div>
        <div>
          <span>图鉴</span>
          <strong>📖 {discovered.length}/{CROPS.length}</strong>
        </div>
        <div>
          <span>累计收成收入</span>
          <strong>+{garden.totalEarned} 🪙</strong>
        </div>
      </div>

      {order && orderCrop ? (
        <div className={`garden-order ${order.fulfilled ? 'is-done' : ''}`} data-fulfilled={order.fulfilled ? 'true' : 'false'}>
          <span className="garden-order-badge">📜 小院订单</span>
          <div className="garden-order-copy">
            <strong>{order.residentName}</strong> 想用 <b>{orderReward} 🪙</b> 换 <em>{order.quantity} 份{orderCrop.name}</em>
            <small>
              含订单加成 +{order.bonus} · 好感 +4 · {order.fulfilled ? '明早会有新的订单' : '交货后明早刷新订单'}
            </small>
          </div>
          <span className="garden-order-count">
            已有 {Math.min(orderHave, order.quantity)}/{order.quantity}
          </span>
          {order.fulfilled ? (
            <span className="garden-order-done">✓ 已交货</span>
          ) : (
            <button
              type="button"
              className="garden-order-btn"
              disabled={busy != null || orderHave < order.quantity}
              onClick={() => void act('fulfill-order', () => api.gardenFulfill())}
              title={orderHave < order.quantity ? `还差 ${order.quantity - orderHave} 份${orderCrop.name}` : '把这份收成送给订单的主人'}
            >
              交货
            </button>
          )}
        </div>
      ) : (
        <div className="garden-order garden-order-empty">
          <span className="garden-order-badge">📜 小院订单</span>
          <span>今晚睡一觉，明早会有一位镇民来敲小院的门。</span>
        </div>
      )}

      <div className="garden-layout">
        <section className="garden-board">
          <div className="garden-section-head">
            <h3>
              菜畦 <span>{plots.length - unlockedCount > 0 ? `还有 ${plots.length - unlockedCount} 块荒地等你开垦` : '六块菜畦都开垦好啦'}</span>
            </h3>
            <button
              type="button"
              className="garden-water-all"
              onClick={() => void act('water-all', () => api.gardenWater())}
              disabled={busy != null || !hasThirsty}
              title={hasThirsty ? '给所有还没喝水的菜苗浇水' : '现在没有需要浇水的菜苗'}
            >
              💧 全部浇水
            </button>
          </div>

          <div className="garden-grid">
            {plots.map((plot) => {
              const crop = plot.cropId ? CROP_BY_ID[plot.cropId] : null;
              const ready = crop ? plot.stage >= crop.growDays : false;
              const progress = crop ? Math.min(100, Math.round((plot.stage / crop.growDays) * 100)) : 0;
              return (
                <article
                  key={plot.id}
                  className={`garden-plot ${!plot.unlocked ? 'is-locked' : ''} ${ready ? 'is-ready' : ''} ${plot.watered ? 'is-watered' : ''}`}
                  data-plot={plot.id}
                  data-crop={plot.cropId ?? ''}
                  data-ready={ready ? 'true' : 'false'}
                >
                  <div className="garden-plot-top">
                    <span className="plot-number">菜畦 {String(plot.index + 1).padStart(2, '0')}</span>
                    {!plot.unlocked ? (
                      <span className="plot-state is-wild">未开垦</span>
                    ) : ready ? (
                      <span className="plot-state is-ready">可收获</span>
                    ) : plot.watered ? (
                      <span className="plot-state is-watered">已浇水</span>
                    ) : crop ? (
                      <span className="plot-state">需要浇水</span>
                    ) : (
                      <span className="plot-state">空地</span>
                    )}
                  </div>

                  <div className="garden-plot-visual">
                    {!plot.unlocked ? (
                      <div className="garden-wild">
                        <span>🌿</span>
                        <i />
                        <i />
                        <i />
                      </div>
                    ) : crop ? (
                      <CropArt cropId={crop.id} stage={plot.stage} className="garden-crop-art" />
                    ) : (
                      <div className="garden-empty-soil">
                        <span>＋</span>
                      </div>
                    )}
                    {ready && <span className="garden-ready-sparkle">✦</span>}
                  </div>

                  {plot.unlocked ? (
                    crop ? (
                      <div className="garden-plot-info">
                        <div className="garden-crop-line">
                          <strong>{crop.name}</strong>
                          <span>
                            {Math.min(plot.stage, crop.growDays)}/{crop.growDays} 天
                          </span>
                        </div>
                        <div className="garden-progress">
                          <i style={{ width: `${progress}%` }} />
                        </div>
                        {ready ? (
                          <button
                            type="button"
                            className="garden-btn is-harvest"
                            disabled={busy != null}
                            onClick={() => void act(`harvest-${plot.id}`, () => api.gardenHarvest(plot.id))}
                          >
                            🧺 收获
                          </button>
                        ) : plot.watered ? (
                          <span className="garden-wait-note">水珠还在叶子上 · 明早见</span>
                        ) : (
                          <button
                            type="button"
                            className="garden-btn is-water"
                            disabled={busy != null}
                            onClick={() => void act(`water-${plot.id}`, () => api.gardenWater(plot.id))}
                          >
                            💧 浇水
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="garden-plot-info">
                        <div className="garden-crop-line">
                          <strong>松软的土</strong>
                          <span>选一颗种子</span>
                        </div>
                        <div className="garden-seed-pick">
                          {availableSeeds.length === 0 ? (
                            <span className="garden-wait-note">种子用完了，去右边邮购吧。</span>
                          ) : (
                            availableSeeds.map((seedCrop) => (
                              <button
                                key={seedCrop.id}
                                type="button"
                                className="seed-pick-btn"
                                data-crop={seedCrop.id}
                                disabled={busy != null}
                                onClick={() => void act(`plant-${plot.id}-${seedCrop.id}`, () => api.gardenPlant(plot.id, seedCrop.id))}
                                title={`播种${seedCrop.name}（种子 ×${garden.seeds[seedCrop.id]}）`}
                              >
                                <span>{seedCrop.icon}</span>
                                <small>×{garden.seeds[seedCrop.id]}</small>
                              </button>
                            ))
                          )}
                        </div>
                      </div>
                    )
                  ) : (
                    <div className="garden-plot-info">
                      <div className="garden-crop-line">
                        <strong>荒地</strong>
                        <span>开垦后可以种</span>
                      </div>
                      {nextLockedId === plot.id && nextCost != null ? (
                        <button
                          type="button"
                          className="garden-btn is-unlock"
                          disabled={busy != null || snapshot.player.coins < nextCost}
                          onClick={() => void act(`unlock-${plot.id}`, () => api.gardenUnlock(plot.id))}
                          title={snapshot.player.coins < nextCost ? `还差 ${nextCost - snapshot.player.coins} 金币` : '把这块荒地翻成新菜畦'}
                        >
                          开垦 · {nextCost} 🪙
                        </button>
                      ) : (
                        <span className="garden-wait-note">先开垦前一块菜畦</span>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
          <p className="garden-tip">
            <span>🌙</span> 只有喝饱水的夜晚，菜苗才会长大；下雨的晚上会替你浇好所有菜畦。睡觉后生长，浇水不用花钱。
          </p>
        </section>

        <aside className="garden-side">
          <section className="garden-panel">
            <div className="garden-side-head">
              <h3>📮 邮购种子</h3>
              <span>库存 {totalSeeds} 包</span>
            </div>
            <div className="garden-seed-shop">
              {CROPS.map((crop) => (
                <div className="garden-shop-row" key={crop.id}>
                  <CropArt cropId={crop.id} className="crop-art-mini" />
                  <div className="garden-shop-main">
                    <div className="garden-shop-name">
                      {crop.name}
                      <span>{crop.growDays} 天 · 售 {crop.sellPrice} 🪙</span>
                    </div>
                    <small>
                      {crop.seedName} ×{garden.seeds[crop.id] ?? 0} · 收成 ×{garden.produce[crop.id] ?? 0}
                    </small>
                  </div>
                  <button
                    type="button"
                    className="garden-buy-btn"
                    disabled={busy != null || snapshot.player.coins < crop.seedCost}
                    onClick={() => void act(`buy-${crop.id}`, () => api.gardenBuy(crop.id))}
                    title={`买一包${crop.seedName}`}
                  >
                    +1 · {crop.seedCost}🪙
                  </button>
                </div>
              ))}
            </div>
          </section>

          <section className="garden-panel">
            <div className="garden-side-head">
              <h3>🧺 收成篮</h3>
              {produceKinds.length > 0 ? (
                <button
                  type="button"
                  className="garden-sell-all"
                  disabled={busy != null}
                  onClick={() => void act('sell-all', () => api.gardenSellAll())}
                  title="把收成篮里的东西一次卖光"
                >
                  全部卖出 · {basketValue}🪙
                </button>
              ) : (
                <span>空空如也</span>
              )}
            </div>
            {produceKinds.length === 0 ? (
              <p className="garden-empty-note">还没有可卖的收成。种下、浇水、睡一觉，明早再来看看。</p>
            ) : (
              <div className="garden-basket-list">
                {produceKinds.map((crop) => (
                  <div className="garden-basket-row" key={crop.id}>
                    <CropArt cropId={crop.id} className="crop-art-mini" />
                    <span className="garden-basket-name">
                      {crop.name} <b>×{garden.produce[crop.id]}</b>
                    </span>
                    <button
                      type="button"
                      className="garden-sell-btn"
                      disabled={busy != null}
                      onClick={() => void act(`sell-${crop.id}`, () => api.gardenSell(crop.id, true))}
                    >
                      全卖 {(garden.produce[crop.id] ?? 0) * crop.sellPrice}🪙
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="garden-panel garden-journal">
            <div className="garden-side-head">
              <h3>🌿 小院手记</h3>
              <span>{goals.filter((goal) => goal.done).length}/{goals.length}</span>
            </div>
            <ul>
              {goals.map((goal) => (
                <li key={goal.text} className={goal.done ? 'is-done' : ''}>
                  <span>{goal.done ? '✓' : '○'}</span>
                  {goal.text}
                </li>
              ))}
            </ul>
            <p className="garden-journal-note">
              {discovered.length === CROPS.length
                ? '图鉴集齐了！小满的小院已经成为镇上最会过日子的角落。'
                : `图鉴已收集：${discovered.map((crop) => crop.name).join('、') || '还没有'}`}
            </p>
          </section>
        </aside>
      </div>
    </ModalShell>
  );
}
