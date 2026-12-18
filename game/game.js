// 《血月圣契》核心对局引擎、五大阵营机制、AI 决策与交互控制（100% 离线）
'use strict';

(() => {
  const { FACTIONS, KEYWORDS, TYPE_LABELS, CARDS, TOKENS, CARD_MAP, DECK_PRESETS, getCardArtSVG } = window.GAME_DATA;

  const MAX_HP = 30;
  const MAX_ENERGY = 10;
  const MAX_HAND = 8;
  const MAX_BOARD = 6;
  const START_HAND = 4;

  // ==================== 简易 Web Audio 离线合成音效 ====================
  const SFX = (() => {
    let ctx = null;
    let enabled = true;
    function getCtx() {
      if (!enabled) return null;
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) ctx = new AC();
      }
      if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ctx;
    }
    function tone(freq, dur, type = 'triangle', vol = 0.08, endFreq = null) {
      const c = getCtx();
      if (!c) return;
      try {
        const osc = c.createOscillator();
        const gain = c.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, c.currentTime);
        if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, c.currentTime + dur);
        gain.gain.setValueAtTime(vol, c.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
        osc.connect(gain);
        gain.connect(c.destination);
        osc.start();
        osc.stop(c.currentTime + dur);
      } catch (_) {}
    }
    return {
      isEnabled: () => enabled,
      toggle: () => { enabled = !enabled; return enabled; },
      playCard: () => tone(360, 0.14, 'triangle', 0.08, 540),
      attack: () => tone(190, 0.16, 'sawtooth', 0.09, 95),
      hit: () => tone(130, 0.14, 'square', 0.08, 65),
      heal: () => tone(520, 0.22, 'sine', 0.07, 780),
      shield: () => tone(680, 0.18, 'sine', 0.07, 420),
      death: () => tone(160, 0.28, 'sawtooth', 0.08, 55),
      error: () => tone(180, 0.12, 'square', 0.06, 140),
      turn: () => tone(440, 0.18, 'triangle', 0.07, 580),
      victory: () => { tone(523, 0.16, 'triangle', 0.09); setTimeout(() => tone(659, 0.16, 'triangle', 0.09), 130); setTimeout(() => tone(784, 0.3, 'triangle', 0.1), 260); },
      defeat: () => { tone(310, 0.2, 'sawtooth', 0.08); setTimeout(() => tone(230, 0.32, 'sawtooth', 0.09), 180); }
    };
  })();

  // ==================== 状态定义 ====================
  let uidCounter = 1;
  let matchToken = 0; // 用于重开时立即作废旧的异步 AI 定时器
  let selectedDeckId = 'all';
  let state = null;
  let uiSelection = null; // { mode: 'attacker', uid } | { mode: 'target_card', handIndex, card }
  let bannerTimer = null;
  let pendingTimers = [];

  function schedule(fn, ms) {
    const token = matchToken;
    const id = setTimeout(() => {
      pendingTimers = pendingTimers.filter(t => t !== id);
      if (token !== matchToken) return;
      fn();
    }, ms);
    pendingTimers.push(id);
    return id;
  }

  function clearPendingTimers() {
    pendingTimers.forEach(id => clearTimeout(id));
    pendingTimers = [];
    if (bannerTimer) {
      clearTimeout(bannerTimer);
      bannerTimer = null;
    }
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function createCardInstance(cardDef) {
    return {
      uid: 'c_' + (uidCounter++),
      id: cardDef.id,
      name: cardDef.name,
      faction: cardDef.faction,
      type: cardDef.type,
      cost: cardDef.cost,
      attack: cardDef.attack || 0,
      health: cardDef.health || 0,
      maxHealth: cardDef.health || 0,
      baseAttack: cardDef.attack || 0,
      baseHealth: cardDef.health || 0,
      target: cardDef.target || 'none',
      keywords: [...(cardDef.keywords || [])],
      hasShield: (cardDef.keywords || []).includes('shield'),
      extraDeathrattle: null,
      text: cardDef.text,
      art: cardDef.art,
      canAttack: false,
      summonedThisTurn: false,
      attackedThisTurn: false
    };
  }

  function buildDeck(presetId) {
    const preset = DECK_PRESETS.find(d => d.id === presetId) || DECK_PRESETS[0];
    const cards = preset.cards.map(id => createCardInstance(CARD_MAP[id]));
    return shuffle(cards);
  }

  function createSide(name, deckId) {
    return {
      name,
      hp: MAX_HP,
      maxHp: MAX_HP,
      energy: 0,
      maxEnergy: 0,
      fatigue: 0,
      deck: buildDeck(deckId),
      hand: [],
      board: [],
      graveyard: [],
      cardsPlayed: 0,
      damageDealt: 0
    };
  }

  function opponentOf(sideKey) {
    return sideKey === 'player' ? 'ai' : 'player';
  }

  // ==================== DOM 引用 ====================
  const el = {
    screenTitle: document.getElementById('screen-title'),
    screenBattle: document.getElementById('screen-battle'),
    screenResult: document.getElementById('screen-result'),
    deckOptions: document.getElementById('deck-options'),
    titleFactionStrip: document.getElementById('title-faction-strip'),
    rulesFactionsList: document.getElementById('rules-factions-list'),
    modalRules: document.getElementById('modal-rules'),

    enemyHero: document.getElementById('enemy-hero'),
    playerHero: document.getElementById('player-hero'),
    enemyHp: document.getElementById('enemy-hp'),
    playerHp: document.getElementById('player-hp'),
    enemyEnergy: document.getElementById('enemy-energy'),
    playerEnergy: document.getElementById('player-energy'),
    enemyDeckCount: document.getElementById('enemy-deck-count'),
    playerDeckCount: document.getElementById('player-deck-count'),
    enemyGraveCount: document.getElementById('enemy-grave-count'),
    playerGraveCount: document.getElementById('player-grave-count'),
    enemyHandCount: document.getElementById('enemy-hand-count'),
    playerHandCount: document.getElementById('player-hand-count'),
    enemyHand: document.getElementById('enemy-hand'),
    playerHand: document.getElementById('player-hand'),
    enemyBoard: document.getElementById('enemy-board'),
    playerBoard: document.getElementById('player-board'),

    turnIndicator: document.getElementById('turn-indicator'),
    actionHint: document.getElementById('action-hint'),
    btnCancelAction: document.getElementById('btn-cancel-action'),
    btnEndTurn: document.getElementById('btn-end-turn'),
    combatLog: document.getElementById('combat-log'),
    turnBanner: document.getElementById('turn-banner'),
    toastContainer: document.getElementById('toast-container'),
    fxLayer: document.getElementById('fx-layer'),

    resultCard: document.getElementById('result-card'),
    resultEmblem: document.getElementById('result-emblem'),
    resultTitle: document.getElementById('result-title'),
    resultSubtitle: document.getElementById('result-subtitle'),
    resultStats: document.getElementById('result-stats')
  };

  // ==================== UI 反馈工具 ====================
  function showToast(msg, type = 'error') {
    if (type === 'error') SFX.error();
    const div = document.createElement('div');
    div.className = 'toast' + (type === 'info' ? ' toast-info' : '');
    div.textContent = msg;
    el.toastContainer.innerHTML = '';
    el.toastContainer.appendChild(div);
    setTimeout(() => {
      if (div.parentNode) div.remove();
    }, 2400);
  }

  function showTurnBanner(text) {
    el.turnBanner.textContent = text;
    el.turnBanner.classList.remove('hidden');
    if (bannerTimer) clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => {
      el.turnBanner.classList.add('hidden');
    }, 900);
  }

  function addLog(msg, kind = 'sys') {
    if (!state) return;
    state.logs.push({ msg, kind });
    const entry = document.createElement('div');
    entry.className = `log-entry log-${kind}`;
    entry.textContent = msg;
    el.combatLog.appendChild(entry);
    el.combatLog.scrollTop = el.combatLog.scrollHeight;
  }

  function spawnFloatText(targetEl, text, cls = 'float-dmg') {
    if (!targetEl) return;
    const rect = targetEl.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return;
    const span = document.createElement('div');
    span.className = `float-num ${cls}`;
    span.textContent = text;
    span.style.left = `${rect.left + rect.width / 2}px`;
    span.style.top = `${rect.top + rect.height * 0.35}px`;
    el.fxLayer.appendChild(span);
    setTimeout(() => span.remove(), 980);
  }

  function pulseElement(targetEl, animClass) {
    if (!targetEl) return;
    targetEl.classList.remove(animClass);
    void targetEl.offsetWidth;
    targetEl.classList.add(animClass);
    setTimeout(() => targetEl.classList.remove(animClass), 380);
  }

  function getUnitDom(sideKey, uid) {
    if (!uid) return sideKey === 'player' ? el.playerHero : el.enemyHero;
    return document.querySelector(`.board-card[data-uid="${uid}"]`);
  }

  // ==================== 核心游戏逻辑 ====================
  function startNewGame() {
    clearPendingTimers();
    matchToken++;
    uidCounter = 1;
    uiSelection = null;
    el.combatLog.innerHTML = '';
    el.fxLayer.innerHTML = '';
    el.toastContainer.innerHTML = '';

    // AI 使用均衡五盟或随机预组，确保五大阵营机制充分展现
    const aiDeckId = 'all';
    state = {
      turn: 1,
      activeSide: 'player',
      gameOver: false,
      winner: null,
      logs: [],
      player: createSide('血月契约者', selectedDeckId),
      ai: createSide('深渊领主', aiDeckId)
    };

    // 开局洗牌并各抽 4 张
    for (let i = 0; i < START_HAND; i++) {
      drawCard('player', true);
      drawCard('ai', true);
    }

    el.screenTitle.classList.remove('active');
    el.screenResult.classList.remove('active');
    el.screenBattle.classList.add('active');

    addLog('对局开始！双方初始生命 30，各抽 4 张起始手牌。', 'sys');
    beginTurn('player');
  }

  function drawCard(sideKey, isOpening = false) {
    if (!state || state.gameOver) return null;
    const side = state[sideKey];
    const logKind = sideKey === 'player' ? 'player' : 'ai';

    if (side.deck.length === 0) {
      side.fatigue += 1;
      const dmg = side.fatigue;
      addLog(`${side.name}牌库已空，受到 ${dmg} 点疲劳伤害！`, logKind);
      if (sideKey === 'player') {
        showToast(`牌库已空！受到 ${dmg} 点疲劳伤害`, 'error');
      }
      damageHero(sideKey, dmg, null);
      return null;
    }

    const card = side.deck.pop();
    if (side.hand.length >= MAX_HAND) {
      addLog(`${side.name}手牌已满(${MAX_HAND}张)，抽到的【${card.name}】被焚毁！`, logKind);
      if (sideKey === 'player') {
        showToast(`手牌已达上限(8张)，【${card.name}】已焚毁`, 'info');
      }
      return null;
    }

    side.hand.push(card);
    if (!isOpening && sideKey === 'player') {
      addLog(`你抽到了【${card.name}】。`, 'player');
    } else if (!isOpening && sideKey === 'ai') {
      addLog(`深渊领主抽取了 1 张手牌。`, 'ai');
    }
    return card;
  }

  function beginTurn(sideKey) {
    if (!state || state.gameOver) return;
    state.activeSide = sideKey;
    uiSelection = null;

    const side = state[sideKey];
    side.maxEnergy = Math.min(MAX_ENERGY, side.maxEnergy + 1);
    side.energy = side.maxEnergy;

    // 刷新己方随从攻击状态
    side.board.forEach(m => {
      m.summonedThisTurn = false;
      m.attackedThisTurn = false;
      m.canAttack = m.attack > 0;
    });

    SFX.turn();
    showTurnBanner(sideKey === 'player' ? `第 ${state.turn} 回合 · 你的回合` : `第 ${state.turn} 回合 · 敌方回合`);
    addLog(`--- 第 ${state.turn} 回合：${side.name}行动（能量 ${side.energy}/${side.maxEnergy}） ---`, 'sys');

    drawCard(sideKey, false);
    if (checkGameOver()) return;

    render();

    if (sideKey === 'ai') {
      runAITurn();
    }
  }

  function endTurn(sideKey) {
    if (!state || state.gameOver || state.activeSide !== sideKey) return;
    uiSelection = null;

    // 触发回合结束效果（自然阵营核心机制）
    const side = state[sideKey];
    const logKind = sideKey === 'player' ? 'player' : 'ai';

    side.board.forEach(m => {
      if (m.id === 'n1') {
        m.attack += 1;
        m.health += 1;
        m.maxHealth += 1;
        addLog(`【${m.name}】回合结束成长，获得 +1/+1。`, logKind);
        spawnFloatText(getUnitDom(sideKey, m.uid), '+1/+1', 'float-buff');
      } else if (m.id === 'n3') {
        let healedAny = false;
        side.board.forEach(ally => {
          if (ally.health < ally.maxHealth) {
            const amt = Math.min(2, ally.maxHealth - ally.health);
            ally.health += amt;
            healedAny = true;
            spawnFloatText(getUnitDom(sideKey, ally.uid), `+${amt}`, 'float-heal');
          }
        });
        if (healedAny) {
          SFX.heal();
          addLog(`【${m.name}】在回合结束时治愈了受伤的友方随从。`, logKind);
        }
      }
    });

    render();
    if (checkGameOver()) return;

    if (sideKey === 'player') {
      schedule(() => beginTurn('ai'), 350);
    } else {
      state.turn += 1;
      schedule(() => beginTurn('player'), 420);
    }
  }

  // ==================== 伤害、治疗、死亡与亡语 ====================
  function healHero(sideKey, amount) {
    if (!state || amount <= 0) return;
    const side = state[sideKey];
    const actual = Math.min(amount, side.maxHp - side.hp);
    if (actual > 0) {
      side.hp += actual;
      SFX.heal();
      spawnFloatText(getUnitDom(sideKey, null), `+${actual}`, 'float-heal');
    }
  }

  function damageHero(targetSideKey, amount, sourceSideKey, isLifesteal = false) {
    if (!state || state.gameOver || amount <= 0) return;
    const targetSide = state[targetSideKey];
    targetSide.hp = Math.max(0, targetSide.hp - amount);
    if (sourceSideKey && sourceSideKey !== targetSideKey) {
      state[sourceSideKey].damageDealt += amount;
    }
    SFX.hit();
    const dom = getUnitDom(targetSideKey, null);
    pulseElement(dom, 'anim-hit');
    spawnFloatText(dom, `-${amount}`, 'float-dmg');

    if (isLifesteal && sourceSideKey) {
      healHero(sourceSideKey, amount);
    }
    checkGameOver();
  }

  function damageMinion(targetSideKey, minion, amount, sourceSideKey, isLifesteal = false) {
    if (!state || !minion || minion.health <= 0 || amount <= 0) return 0;
    const dom = getUnitDom(targetSideKey, minion.uid);

    if (minion.hasShield) {
      minion.hasShield = false;
      minion.keywords = minion.keywords.filter(k => k !== 'shield');
      SFX.shield();
      pulseElement(dom, 'anim-hit');
      spawnFloatText(dom, '护盾破损!', 'float-shield');
      addLog(`【${minion.name}】的护盾抵挡了本次伤害！`, targetSideKey === 'player' ? 'player' : 'ai');
      return 0;
    }

    minion.health -= amount;
    if (sourceSideKey && sourceSideKey !== targetSideKey) {
      state[sourceSideKey].damageDealt += amount;
    }
    SFX.hit();
    pulseElement(dom, 'anim-hit');
    spawnFloatText(dom, `-${amount}`, 'float-dmg');

    if (isLifesteal && sourceSideKey) {
      healHero(sourceSideKey, amount);
    }
    return amount;
  }

  function destroyMinionDirectly(targetSideKey, minion) {
    if (!minion) return;
    minion.hasShield = false;
    minion.health = 0;
    const dom = getUnitDom(targetSideKey, minion.uid);
    spawnFloatText(dom, '湮灭!', 'float-dmg');
  }

  function resolveDeaths() {
    if (!state || state.gameOver) return;
    let loopGuard = 0;
    while (loopGuard++ < 10) {
      const deadList = [];
      ['player', 'ai'].forEach(sk => {
        const alive = [];
        state[sk].board.forEach(m => {
          if (m.health <= 0) {
            deadList.push({ sideKey: sk, minion: m });
          } else {
            alive.push(m);
          }
        });
        state[sk].board = alive;
      });

      if (deadList.length === 0) break;

      SFX.death();
      deadList.forEach(({ sideKey, minion }) => {
        const side = state[sideKey];
        const logKind = sideKey === 'player' ? 'player' : 'ai';
        side.graveyard.push(minion.id);
        addLog(`${side.name}的【${minion.name}】阵亡。`, logKind);

        // 亡灵机制：冥河收割者(u2)在友方随从阵亡时获得 +1/+1
        side.board.forEach(ally => {
          if (ally.id === 'u2' && ally.health > 0) {
            ally.attack += 1;
            ally.health += 1;
            ally.maxHealth += 1;
            addLog(`【${ally.name}】吸收亡魂，获得 +1/+1！`, logKind);
            spawnFloatText(getUnitDom(sideKey, ally.uid), '+1/+1', 'float-buff');
          }
        });

        triggerDeathrattle(sideKey, minion);
      });

      if (checkGameOver()) break;
    }
  }

  function triggerDeathrattle(sideKey, minion) {
    const side = state[sideKey];
    const enemyKey = opponentOf(sideKey);
    const logKind = sideKey === 'player' ? 'player' : 'ai';

    if (minion.id === 'u1') {
      // 墓穴骷髅：召唤 1/1 残骨傀儡
      if (side.board.length < MAX_BOARD) {
        const tok = createCardInstance(TOKENS.skeleton_token);
        tok.summonedThisTurn = true;
        tok.canAttack = false;
        side.board.push(tok);
        addLog(`亡语触发：【${minion.name}】召唤了 1/1【残骨傀儡】！`, logKind);
      }
    } else if (minion.id === 'u3') {
      // 骸骨巨像：随机复活 1 名本局阵亡的友方随从（排除自身）
      const candidates = side.graveyard.filter(cid => cid !== 'u3' && CARD_MAP[cid] && CARD_MAP[cid].type === 'minion');
      if (candidates.length > 0 && side.board.length < MAX_BOARD) {
        const pickId = candidates[Math.floor(Math.random() * candidates.length)];
        const revived = createCardInstance(CARD_MAP[pickId]);
        revived.summonedThisTurn = true;
        revived.canAttack = revived.keywords.includes('charge');
        side.board.push(revived);
        addLog(`亡语触发：【${minion.name}】复活了【${revived.name}】！`, logKind);
      }
    } else if (minion.id === 'v1') {
      // 虚空行者：随机弃 1 张手牌，若成功弃牌则抽 2 张
      const discarded = discardRandomCard(sideKey);
      if (discarded) {
        addLog(`亡语触发：【${minion.name}】弃置了【${discarded.name}】并抽 2 张牌！`, logKind);
        drawCard(sideKey, false);
        drawCard(sideKey, false);
      } else {
        addLog(`亡语触发：【${minion.name}】无手牌可弃。`, logKind);
      }
    }

    // 死灵法典附加的亡语：对所有敌方随从造成 2 点伤害
    if (minion.extraDeathrattle === 'aoe2_enemy_minions') {
      addLog(`死灵法典亡语触发：对所有敌方随从造成 2 点伤害！`, logKind);
      state[enemyKey].board.forEach(em => {
        damageMinion(enemyKey, em, 2, sideKey, false);
      });
    }
  }

  function discardRandomCard(sideKey) {
    const side = state[sideKey];
    if (side.hand.length === 0) return null;
    const idx = Math.floor(Math.random() * side.hand.length);
    const [removed] = side.hand.splice(idx, 1);
    return removed;
  }

  // ==================== 出牌合法性检查与结算 ====================
  function getValidTargetsForCard(sideKey, card) {
    const enemyKey = opponentOf(sideKey);
    if (card.target === 'friendly_minion') {
      return state[sideKey].board.map(m => ({ sideKey, uid: m.uid }));
    }
    if (card.target === 'enemy_minion') {
      return state[enemyKey].board.map(m => ({ sideKey: enemyKey, uid: m.uid }));
    }
    if (card.target === 'enemy_any') {
      return [
        { sideKey: enemyKey, uid: null },
        ...state[enemyKey].board.map(m => ({ sideKey: enemyKey, uid: m.uid }))
      ];
    }
    return [];
  }

  function validatePlayCard(sideKey, handIndex) {
    if (!state || state.gameOver) return { ok: false, reason: '对局已结束' };
    if (state.activeSide !== sideKey) return { ok: false, reason: '当前为敌方回合，请等待对手行动' };
    const side = state[sideKey];
    const card = side.hand[handIndex];
    if (!card) return { ok: false, reason: '未找到该手牌' };
    if (card.cost > side.energy) {
      return { ok: false, reason: `能量不足（需要 ${card.cost} 点，当前仅剩 ${side.energy} 点）` };
    }
    if (card.type === 'minion' && side.board.length >= MAX_BOARD) {
      return { ok: false, reason: `战场已满（上限 ${MAX_BOARD} 名随从），无法继续上场` };
    }
    if (card.target && card.target !== 'none') {
      const targets = getValidTargetsForCard(sideKey, card);
      if (targets.length === 0) {
        return { ok: false, reason: '场上没有合法目标，无法使用该卡牌' };
      }
    }
    return { ok: true, card };
  }

  function executePlayCard(sideKey, handIndex, target = null) {
    const check = validatePlayCard(sideKey, handIndex);
    if (!check.ok) {
      if (sideKey === 'player') showToast(check.reason, 'error');
      return false;
    }

    const side = state[sideKey];
    const enemyKey = opponentOf(sideKey);
    const logKind = sideKey === 'player' ? 'player' : 'ai';

    // 校验目标合法性
    if (check.card.target && check.card.target !== 'none') {
      const validList = getValidTargetsForCard(sideKey, check.card);
      const matched = target && validList.some(t => t.sideKey === target.sideKey && t.uid === target.uid);
      if (!matched) {
        if (sideKey === 'player') showToast('目标不合法：请选择高亮的合法目标', 'error');
        return false;
      }
    }

    const [card] = side.hand.splice(handIndex, 1);
    side.energy -= card.cost;
    side.cardsPlayed += 1;
    uiSelection = null;
    SFX.playCard();

    if (card.type === 'minion') {
      card.summonedThisTurn = true;
      card.attackedThisTurn = false;
      card.canAttack = card.keywords.includes('charge') && card.attack > 0;
      side.board.push(card);
      addLog(`${side.name}召唤了随从【${card.name}】(${card.attack}/${card.health})。`, logKind);
      render();
      pulseElement(getUnitDom(sideKey, card.uid), 'anim-summon');
      resolveMinionETB(sideKey, card);
    } else if (card.type === 'spell') {
      addLog(`${side.name}施放法术【${card.name}】。`, logKind);
      resolveSpell(sideKey, card, target);
    } else if (card.type === 'buff') {
      addLog(`${side.name}使用装备【${card.name}】。`, logKind);
      resolveBuff(sideKey, card, target);
    }

    resolveDeaths();
    checkGameOver();
    render();
    return true;
  }

  function resolveMinionETB(sideKey, card) {
    const side = state[sideKey];
    const enemyKey = opponentOf(sideKey);
    const logKind = sideKey === 'player' ? 'player' : 'ai';

    if (card.id === 'd1') {
      addLog(`【血契小鬼】入场反噬，对${side.name}造成 2 点伤害。`, logKind);
      damageHero(sideKey, 2, sideKey);
    } else if (card.id === 'd2') {
      addLog(`【深渊狂战魔】入场反噬，对${side.name}造成 3 点伤害。`, logKind);
      damageHero(sideKey, 3, sideKey);
    } else if (card.id === 'd3') {
      addLog(`【狱火领主】降临！对所有其他角色造成 2 点烈焰伤害！`, logKind);
      const isLS = card.keywords.includes('lifesteal');
      damageHero(sideKey, 2, sideKey, false);
      damageHero(enemyKey, 2, sideKey, isLS);
      side.board.forEach(m => { if (m.uid !== card.uid) damageMinion(sideKey, m, 2, sideKey, false); });
      state[enemyKey].board.forEach(m => damageMinion(enemyKey, m, 2, sideKey, isLS));
    } else if (card.id === 'h2') {
      addLog(`【晨曦牧师】为${side.name}恢复 3 点生命值。`, logKind);
      healHero(sideKey, 3);
    } else if (card.id === 'n2') {
      const others = side.board.filter(m => m.uid !== card.uid);
      if (others.length > 0) {
        const pick = others[Math.floor(Math.random() * others.length)];
        pick.attack += 1;
        pick.health += 1;
        pick.maxHealth += 1;
        addLog(`【林地猎手】激励了【${pick.name}】，使其获得 +1/+1。`, logKind);
        spawnFloatText(getUnitDom(sideKey, pick.uid), '+1/+1', 'float-buff');
      }
    } else if (card.id === 'v2') {
      addLog(`【裂隙魔导师】发射 3 枚虚空奥弹！`, logKind);
      for (let i = 0; i < 3; i++) {
        if (state.gameOver) break;
        const livingEnemyMinions = state[enemyKey].board.filter(m => m.health > 0);
        const pool = [{ isHero: true }, ...livingEnemyMinions.map(m => ({ isHero: false, minion: m }))];
        const hit = pool[Math.floor(Math.random() * pool.length)];
        if (hit.isHero) {
          damageHero(enemyKey, 1, sideKey);
        } else {
          damageMinion(enemyKey, hit.minion, 1, sideKey);
        }
      }
    } else if (card.id === 'v3') {
      const disc = discardRandomCard(sideKey);
      if (disc) {
        card.attack += 2;
        card.health += 2;
        card.maxHealth += 2;
        addLog(`【混沌吞噬者】吞噬手牌【${disc.name}】，获得 +2/+2！`, logKind);
        spawnFloatText(getUnitDom(sideKey, card.uid), '+2/+2', 'float-buff');
      }
    }
  }

  function resolveSpell(sideKey, card, target) {
    const side = state[sideKey];
    const enemyKey = opponentOf(sideKey);
    const logKind = sideKey === 'player' ? 'player' : 'ai';

    if (card.id === 'u4') {
      // 灵魂献祭：牺牲友方随从，抽2牌并打敌方英雄3血
      const victim = side.board.find(m => m.uid === target.uid);
      if (victim) {
        destroyMinionDirectly(sideKey, victim);
        resolveDeaths();
      }
      drawCard(sideKey, false);
      drawCard(sideKey, false);
      damageHero(enemyKey, 3, sideKey);
      addLog(`【灵魂献祭】生效：抽 2 张牌并对敌方英雄造成 3 点伤害！`, logKind);
    } else if (card.id === 'd4') {
      // 地狱烈焰：对所有敌方单位造成3点伤害，己方英雄受2伤
      damageHero(enemyKey, 3, sideKey);
      state[enemyKey].board.forEach(m => damageMinion(enemyKey, m, 3, sideKey));
      damageHero(sideKey, 2, sideKey);
      addLog(`【地狱烈焰】席卷敌阵（造成 3 点伤害），自身承受 2 点反噬。`, logKind);
    } else if (card.id === 'h4') {
      // 圣光裁决：对1个敌方目标造成3伤，己方英雄回3血
      if (target.uid === null) {
        damageHero(enemyKey, 3, sideKey);
      } else {
        const em = state[enemyKey].board.find(m => m.uid === target.uid);
        if (em) damageMinion(enemyKey, em, 3, sideKey);
      }
      healHero(sideKey, 3);
      addLog(`【圣光裁决】造成 3 点伤害并恢复 3 点生命。`, logKind);
    } else if (card.id === 'n4') {
      // 野性呼唤：召唤2只2/2林狼，所有友方随从+1/+0
      for (let i = 0; i < 2; i++) {
        if (side.board.length < MAX_BOARD) {
          const wolf = createCardInstance(TOKENS.wolf_token);
          wolf.summonedThisTurn = true;
          wolf.canAttack = false;
          side.board.push(wolf);
        }
      }
      side.board.forEach(m => {
        m.attack += 1;
        spawnFloatText(getUnitDom(sideKey, m.uid), '+1/+0', 'float-buff');
      });
      addLog(`【野性呼唤】召来林狼，全体友方随从获得 +1/+0！`, logKind);
    } else if (card.id === 'v4') {
      // 湮灭射线：消灭1名敌方随从（无视护盾），随机弃1手牌
      const em = state[enemyKey].board.find(m => m.uid === target.uid);
      if (em) {
        destroyMinionDirectly(enemyKey, em);
        addLog(`【湮灭射线】直接消灭了【${em.name}】！`, logKind);
      }
      const disc = discardRandomCard(sideKey);
      if (disc) addLog(`【湮灭射线】代价：随机弃置了【${disc.name}】。`, logKind);
    }
  }

  function resolveBuff(sideKey, card, target) {
    const side = state[sideKey];
    const enemyKey = opponentOf(sideKey);
    const logKind = sideKey === 'player' ? 'player' : 'ai';
    const ally = side.board.find(m => m.uid === target.uid);
    if (!ally) return;

    if (card.id === 'u5') {
      ally.attack += 2;
      ally.health += 2;
      ally.maxHealth += 2;
      if (!ally.keywords.includes('deathrattle')) ally.keywords.push('deathrattle');
      ally.extraDeathrattle = 'aoe2_enemy_minions';
      spawnFloatText(getUnitDom(sideKey, ally.uid), '+2/+2 亡语', 'float-buff');
      addLog(`【死灵法典】强化【${ally.name}】+2/+2 并赋予群体亡语。`, logKind);
    } else if (card.id === 'd5') {
      ally.attack += 4;
      if (!ally.keywords.includes('charge')) ally.keywords.push('charge');
      if (!ally.attackedThisTurn) ally.canAttack = true;
      damageHero(sideKey, 2, sideKey);
      spawnFloatText(getUnitDom(sideKey, ally.uid), '+4/+0 冲锋', 'float-buff');
      addLog(`【魔血战刃】赋予【${ally.name}】+4/+0 与冲锋，己方英雄受 2 伤。`, logKind);
    } else if (card.id === 'h5') {
      ally.attack += 1;
      ally.health += 3;
      ally.maxHealth += 3;
      ally.hasShield = true;
      if (!ally.keywords.includes('shield')) ally.keywords.push('shield');
      spawnFloatText(getUnitDom(sideKey, ally.uid), '+1/+3 护盾', 'float-shield');
      addLog(`【圣洁徽记】强化【${ally.name}】+1/+3 并赋予护盾。`, logKind);
    } else if (card.id === 'n5') {
      ally.attack += 2;
      ally.health += 3;
      ally.maxHealth += 3;
      if (!ally.keywords.includes('taunt')) ally.keywords.push('taunt');
      spawnFloatText(getUnitDom(sideKey, ally.uid), '+2/+3 嘲讽', 'float-buff');
      addLog(`【生命藤甲】强化【${ally.name}】+2/+3 并赋予嘲讽。`, logKind);
    } else if (card.id === 'v5') {
      ally.attack += 2;
      ally.health += 1;
      ally.maxHealth += 1;
      spawnFloatText(getUnitDom(sideKey, ally.uid), '+2/+1', 'float-buff');
      drawCard(sideKey, false);
      // 随机对 1 个敌方目标造成 2 点伤害
      const livingEnemies = state[enemyKey].board.filter(m => m.health > 0);
      const pool = [{ isHero: true }, ...livingEnemies.map(m => ({ isHero: false, minion: m }))];
      const hit = pool[Math.floor(Math.random() * pool.length)];
      if (hit.isHero) {
        damageHero(enemyKey, 2, sideKey);
      } else {
        damageMinion(enemyKey, hit.minion, 2, sideKey);
      }
      addLog(`【虚空之眼】强化【${ally.name}】+2/+1，抽 1 牌并随机造成 2 点虚空伤害。`, logKind);
    }
  }

  // ==================== 随从攻击与嘲讽校验 ====================
  function getEnemyTaunts(enemyKey) {
    return state[enemyKey].board.filter(m => m.health > 0 && m.keywords.includes('taunt'));
  }

  function validateAttacker(sideKey, uid) {
    if (!state || state.gameOver) return { ok: false, reason: '对局已结束' };
    if (state.activeSide !== sideKey) return { ok: false, reason: '当前为敌方回合，无法操作随从' };
    const minion = state[sideKey].board.find(m => m.uid === uid);
    if (!minion) return { ok: false, reason: '未找到该随从' };
    if (minion.attack <= 0) return { ok: false, reason: '攻击力为 0 的随从无法发起攻击' };
    if (minion.attackedThisTurn) return { ok: false, reason: '该随从本回合已经攻击过了' };
    if (!minion.canAttack) {
      return { ok: false, reason: '该随从刚上场，本回合无法攻击（需等待下回合或拥有「冲锋」）' };
    }
    return { ok: true, minion };
  }

  function validateAttackTarget(attackerSideKey, targetSideKey, targetUid) {
    const enemyKey = opponentOf(attackerSideKey);
    if (targetSideKey !== enemyKey) {
      return { ok: false, reason: '目标不合法：不能攻击友方单位或己方英雄' };
    }
    const taunts = getEnemyTaunts(enemyKey);
    if (taunts.length > 0) {
      if (targetUid === null || !taunts.some(t => t.uid === targetUid)) {
        return { ok: false, reason: '目标不合法：必须优先攻击带有「嘲讽」的敌方随从' };
      }
    }
    if (targetUid !== null) {
      const targetMinion = state[enemyKey].board.find(m => m.uid === targetUid);
      if (!targetMinion || targetMinion.health <= 0) {
        return { ok: false, reason: '目标随从已不在场上' };
      }
    }
    return { ok: true };
  }

  function executeAttack(attackerSideKey, attackerUid, targetSideKey, targetUid) {
    const chkA = validateAttacker(attackerSideKey, attackerUid);
    if (!chkA.ok) {
      if (attackerSideKey === 'player') showToast(chkA.reason, 'error');
      return false;
    }
    const chkT = validateAttackTarget(attackerSideKey, targetSideKey, targetUid);
    if (!chkT.ok) {
      if (attackerSideKey === 'player') showToast(chkT.reason, 'error');
      return false;
    }

    const attacker = chkA.minion;
    const enemyKey = opponentOf(attackerSideKey);
    const logKind = attackerSideKey === 'player' ? 'player' : 'ai';

    attacker.attackedThisTurn = true;
    attacker.canAttack = false;
    uiSelection = null;

    SFX.attack();
    pulseElement(getUnitDom(attackerSideKey, attacker.uid), attackerSideKey === 'player' ? 'anim-attack-up' : 'anim-attack-down');

    const attackerLS = attacker.keywords.includes('lifesteal');

    if (targetUid === null) {
      addLog(`【${attacker.name}】攻击敌方英雄，造成 ${attacker.attack} 点伤害！`, logKind);
      damageHero(enemyKey, attacker.attack, attackerSideKey, attackerLS);
    } else {
      const defender = state[enemyKey].board.find(m => m.uid === targetUid);
      const defenderLS = defender.keywords.includes('lifesteal');
      addLog(`【${attacker.name}】(${attacker.attack}/${attacker.health}) 攻击【${defender.name}】(${defender.attack}/${defender.health})。`, logKind);
      const dmgToDef = damageMinion(enemyKey, defender, attacker.attack, attackerSideKey, attackerLS);
      const dmgToAtk = damageMinion(attackerSideKey, attacker, defender.attack, enemyKey, defenderLS);
      void dmgToDef;
      void dmgToAtk;
    }

    resolveDeaths();
    checkGameOver();
    render();
    return true;
  }

  // ==================== 胜负判定 ====================
  function checkGameOver() {
    if (!state || state.gameOver) return Boolean(state && state.gameOver);
    if (state.player.hp <= 0 || state.ai.hp <= 0) {
      state.gameOver = true;
      state.winner = (state.ai.hp <= 0 && state.player.hp > 0) ? 'player' : 'ai';
      clearPendingTimers();
      el.turnBanner.classList.add('hidden');
      render();
      showResultScreen();
      return true;
    }
    return false;
  }

  function showResultScreen() {
    const win = state.winner === 'player';
    el.resultCard.classList.toggle('defeat', !win);
    el.resultEmblem.textContent = win ? '👑' : '💀';
    el.resultTitle.textContent = win ? '胜利' : '战败';
    el.resultSubtitle.textContent = win
      ? '你以绝对战术击溃了深渊领主，血月圣契归你掌控！'
      : '你的生命归零，深渊吞噬了战场。重整牌组再战一局吧！';

    if (win) SFX.victory(); else SFX.defeat();

    el.resultStats.innerHTML = `
      <div class="result-stat-item">对局回合数<strong>${state.turn}</strong></div>
      <div class="result-stat-item">己方剩余生命<strong>${state.player.hp} / ${MAX_HP}</strong></div>
      <div class="result-stat-item">己方出牌数<strong>${state.player.cardsPlayed}</strong></div>
      <div class="result-stat-item">己方累计伤害<strong>${state.player.damageDealt}</strong></div>
    `;
    el.screenResult.classList.add('active');
  }

  // ==================== AI 智能决策引擎 ====================
  function runAITurn() {
    if (!state || state.gameOver || state.activeSide !== 'ai') return;
    const token = matchToken;

    function nextAIStep() {
      if (token !== matchToken || !state || state.gameOver || state.activeSide !== 'ai') return;

      // 1. 优先检查能否直接斩杀玩家（场上可攻击随从 + 手中直伤法术）
      const lethalAction = findAILethalAction();
      if (lethalAction) {
        performAIAction(lethalAction);
        schedule(nextAIStep, 520);
        return;
      }

      // 2. 尝试打出手牌中价值最高的合法卡牌
      const bestPlay = findBestAICardPlay();
      if (bestPlay) {
        performAIAction(bestPlay);
        schedule(nextAIStep, 560);
        return;
      }

      // 3. 尝试进行随从攻击（优先解嘲讽、优势交换、斩杀打脸）
      const bestAttack = findBestAIAttack();
      if (bestAttack) {
        performAIAction(bestAttack);
        schedule(nextAIStep, 520);
        return;
      }

      // 4. 无更多合法操作，结束 AI 回合
      schedule(() => endTurn('ai'), 420);
    }

    schedule(nextAIStep, 580);
  }

  function performAIAction(action) {
    if (action.kind === 'play') {
      executePlayCard('ai', action.handIndex, action.target || null);
    } else if (action.kind === 'attack') {
      executeAttack('ai', action.attackerUid, 'player', action.targetUid);
    }
  }

  function findAILethalAction() {
    const ai = state.ai;
    const player = state.player;
    const playerTaunts = getEnemyTaunts('player');

    // 若玩家无嘲讽，计算当前可攻击总伤害
    if (playerTaunts.length === 0) {
      const readyAttackers = ai.board.filter(m => m.canAttack && !m.attackedThisTurn && m.attack > 0);
      const boardDmg = readyAttackers.reduce((sum, m) => sum + m.attack, 0);
      if (boardDmg >= player.hp && readyAttackers.length > 0) {
        return { kind: 'attack', attackerUid: readyAttackers[0].uid, targetUid: null };
      }
      // 检查直伤法术是否能斩杀
      for (let i = 0; i < ai.hand.length; i++) {
        const c = ai.hand[i];
        if (c.cost > ai.energy) continue;
        if (c.id === 'h4' && 3 >= player.hp) {
          return { kind: 'play', handIndex: i, target: { sideKey: 'player', uid: null } };
        }
        if (c.id === 'd4' && 3 >= player.hp && ai.hp > 2) {
          return { kind: 'play', handIndex: i, target: null };
        }
      }
    }
    return null;
  }

  function findBestAICardPlay() {
    const ai = state.ai;
    const player = state.player;
    let best = null;
    let bestScore = -999;

    for (let i = 0; i < ai.hand.length; i++) {
      const check = validatePlayCard('ai', i);
      if (!check.ok) continue;
      const c = check.card;

      let score = c.cost * 2.2;
      let target = null;

      if (c.type === 'minion') {
        score += (c.attack + c.health) * 1.1;
        if (c.keywords.includes('taunt') && ai.hp <= 18) score += 4;
        if (c.keywords.includes('charge')) score += 2.5;
        if (c.id === 'd1' || c.id === 'd2') {
          const selfDmg = c.id === 'd1' ? 2 : 3;
          if (ai.hp <= selfDmg) score -= 50; // 避免自杀
        }
        if (c.id === 'd3' && ai.hp <= 2) score -= 50;
        if (c.id === 'h2' && ai.hp < MAX_HP) score += 3;
      } else if (c.type === 'spell') {
        if (c.id === 'd4') {
          if (ai.hp <= 2) { score -= 50; }
          else { score += player.board.length * 4.5 + 2; }
        } else if (c.id === 'n4') {
          const space = MAX_BOARD - ai.board.length;
          score += space * 3 + ai.board.length * 1.5;
        } else if (c.id === 'u4') {
          // 优先牺牲低血/亡语随从
          const sorted = [...ai.board].sort((a, b) => {
            const sa = (a.keywords.includes('deathrattle') ? -5 : 0) + a.attack + a.health;
            const sb = (b.keywords.includes('deathrattle') ? -5 : 0) + b.attack + b.health;
            return sa - sb;
          });
          if (sorted.length > 0 && (sorted[0].attack + sorted[0].health <= 4 || sorted[0].keywords.includes('deathrattle'))) {
            target = { sideKey: 'ai', uid: sorted[0].uid };
            score += 6;
          } else {
            score -= 10;
          }
        } else if (c.id === 'h4') {
          // 优先解 3 血以内高威胁随从，否则打脸
          const killable = player.board.filter(m => !m.hasShield && m.health <= 3).sort((a, b) => b.attack - a.attack);
          if (killable.length > 0) {
            target = { sideKey: 'player', uid: killable[0].uid };
            score += 6 + killable[0].attack;
          } else {
            target = { sideKey: 'player', uid: null };
            score += (ai.hp <= 22 ? 5 : 2.5);
          }
        } else if (c.id === 'v4') {
          // 湮灭射线：解玩家最高价值随从
          const threats = [...player.board].sort((a, b) => (b.attack + b.health + (b.hasShield ? 3 : 0)) - (a.attack + a.health + (a.hasShield ? 3 : 0)));
          if (threats.length > 0) {
            target = { sideKey: 'player', uid: threats[0].uid };
            score += threats[0].attack + threats[0].health;
          }
        }
      } else if (c.type === 'buff') {
        if (c.id === 'd5' && ai.hp <= 2) {
          score -= 50;
        } else if (ai.board.length > 0) {
          // 优先给本回合能打或高血随从贴装备
          const sorted = [...ai.board].sort((a, b) => {
            const sa = (a.canAttack ? 4 : 0) + a.health;
            const sb = (b.canAttack ? 4 : 0) + b.health;
            return sb - sa;
          });
          target = { sideKey: 'ai', uid: sorted[0].uid };
          score += 5.5;
        }
      }

      if (score > bestScore && score > 0) {
        bestScore = score;
        best = { kind: 'play', handIndex: i, target };
      }
    }
    return best;
  }

  function findBestAIAttack() {
    const ai = state.ai;
    const player = state.player;
    const ready = ai.board.filter(m => m.canAttack && !m.attackedThisTurn && m.attack > 0);
    if (ready.length === 0) return null;

    const taunts = getEnemyTaunts('player');

    // 情况 A：玩家场上有嘲讽，必须优先解嘲讽
    if (taunts.length > 0) {
      const targetTaunt = taunts.sort((a, b) => a.health - b.health)[0];
      // 若有护盾，优先用攻击力最低的破盾
      if (targetTaunt.hasShield) {
        const weakest = [...ready].sort((a, b) => a.attack - b.attack)[0];
        return { kind: 'attack', attackerUid: weakest.uid, targetUid: targetTaunt.uid };
      }
      // 优先找刚好能击杀的最小攻击者
      const killers = ready.filter(m => m.attack >= targetTaunt.health).sort((a, b) => a.attack - b.attack);
      const attacker = killers.length > 0 ? killers[0] : ready[0];
      return { kind: 'attack', attackerUid: attacker.uid, targetUid: targetTaunt.uid };
    }

    // 情况 B：无嘲讽，先找优势交换（能杀敌方随从且自己不死，或换掉高攻威胁）
    for (const atk of ready) {
      const favorable = player.board
        .filter(em => !em.hasShield && atk.attack >= em.health && (atk.hasShield || atk.health > em.attack || em.attack >= atk.attack + 1))
        .sort((a, b) => b.attack - a.attack);
      if (favorable.length > 0) {
        return { kind: 'attack', attackerUid: atk.uid, targetUid: favorable[0].uid };
      }
    }

    // 情况 C：直接攻击玩家英雄
    return { kind: 'attack', attackerUid: ready[0].uid, targetUid: null };
  }

  // ==================== 鼠标点击交互 ====================
  function onHandCardClick(handIndex) {
    if (!state || state.gameOver) return;
    const check = validatePlayCard('player', handIndex);
    if (!check.ok) {
      showToast(check.reason, 'error');
      return;
    }

    const card = check.card;
    if (card.target && card.target !== 'none') {
      // 若重复点击同一张卡则取消选定
      if (uiSelection && uiSelection.mode === 'target_card' && uiSelection.handIndex === handIndex) {
        uiSelection = null;
      } else {
        uiSelection = { mode: 'target_card', handIndex, card };
      }
      render();
    } else {
      executePlayCard('player', handIndex, null);
    }
  }

  function onBoardMinionClick(sideKey, uid) {
    if (!state || state.gameOver) return;
    if (state.activeSide !== 'player') {
      showToast('当前为敌方回合，请等待对手行动', 'error');
      return;
    }

    // 若正处于法术/装备选目标模式
    if (uiSelection && uiSelection.mode === 'target_card') {
      executePlayCard('player', uiSelection.handIndex, { sideKey, uid });
      return;
    }

    // 若已选定己方攻击者
    if (uiSelection && uiSelection.mode === 'attacker') {
      if (sideKey === 'player' && uiSelection.uid === uid) {
        uiSelection = null;
        render();
        return;
      }
      if (sideKey === 'player') {
        // 切换为另一个己方攻击者，或提示不能攻击友方
        const chk = validateAttacker('player', uid);
        if (chk.ok) {
          uiSelection = { mode: 'attacker', uid };
          render();
        } else {
          showToast('不能攻击友方随从；' + chk.reason, 'error');
        }
        return;
      }
      executeAttack('player', uiSelection.uid, sideKey, uid);
      return;
    }

    // 尚未选定任何操作：点击己方随从 -> 选为攻击者；点击敌方随从 -> 提示先选攻击者
    if (sideKey === 'player') {
      const chk = validateAttacker('player', uid);
      if (!chk.ok) {
        showToast(chk.reason, 'error');
        return;
      }
      uiSelection = { mode: 'attacker', uid };
      render();
    } else {
      showToast('请先点击己方就绪随从，再点击敌方目标发起攻击', 'info');
    }
  }

  function onHeroClick(sideKey) {
    if (!state || state.gameOver) return;
    if (state.activeSide !== 'player') {
      showToast('当前为敌方回合，请等待对手行动', 'error');
      return;
    }

    if (uiSelection && uiSelection.mode === 'target_card') {
      executePlayCard('player', uiSelection.handIndex, { sideKey, uid: null });
      return;
    }

    if (uiSelection && uiSelection.mode === 'attacker') {
      executeAttack('player', uiSelection.uid, sideKey, null);
      return;
    }

    if (sideKey === 'ai') {
      showToast('请先选择一名己方就绪随从或直伤法术，再点击敌方英雄', 'info');
    }
  }

  // ==================== 渲染引擎 ====================
  function renderCardElement(card, opts = {}) {
    const f = FACTIONS[card.faction] || FACTIONS.undead;
    const div = document.createElement('div');
    div.className = 'card' + (opts.isBoard ? ' board-card' : '');
    div.style.setProperty('--fc', f.color);
    div.style.setProperty('--fa', f.accent);
    if (opts.uid) div.dataset.uid = opts.uid;

    if (opts.playable) div.classList.add('playable');
    if (opts.unplayable) div.classList.add('unplayable');
    if (opts.selected) div.classList.add('selected');
    if (opts.canAttack) div.classList.add('can-attack');
    if (opts.isBoard && card.keywords.includes('taunt')) div.classList.add('is-taunt');
    if (opts.isBoard && card.hasShield) div.classList.add('has-shield');
    if (opts.validTarget) div.classList.add(opts.validFriendly ? 'valid-target-friendly' : 'valid-target');

    const kwHtml = card.keywords.map(k => {
      const kw = KEYWORDS[k];
      return kw ? `<span class="kw-badge">${kw.icon}${kw.short}</span>` : '';
    }).join('');

    const hpCls = card.health < card.maxHealth ? 'damaged' : (card.maxHealth > card.baseHealth ? 'buffed' : '');
    const footerHtml = card.type === 'minion'
      ? `<div class="card-footer">
           <span class="stat-gem stat-atk" title="攻击力">⚔${card.attack}</span>
           <span class="card-state-badge ${opts.canAttack ? 'ready' : ''}">${opts.isBoard ? (opts.canAttack ? '可攻击' : (card.attackedThisTurn ? '已攻击' : '休眠')) : TYPE_LABELS[card.type]}</span>
           <span class="stat-gem stat-hp ${hpCls}" title="生命值">❤${card.health}</span>
         </div>`
      : `<div class="card-footer">
           <span class="card-state-badge">${f.name} · ${TYPE_LABELS[card.type]}</span>
           <span class="card-state-badge">${card.target && card.target !== 'none' ? '需选目标' : '直接施放'}</span>
         </div>`;

    div.innerHTML = `
      <div class="card-top">
        <span class="card-cost" title="能量费用">${card.cost}</span>
        <span class="card-name" title="${card.name}">${card.name}</span>
        <span class="card-type-tag">${TYPE_LABELS[card.type]}</span>
      </div>
      <div class="card-art">
        ${getCardArtSVG(card.art, card.faction)}
        <span class="card-faction-badge">${f.name}</span>
      </div>
      <div class="card-keywords">${kwHtml}</div>
      <div class="card-text" title="${card.text}">${card.text}</div>
      ${footerHtml}
    `;
    return div;
  }

  function render() {
    if (!state) return;

    // 数值与状态
    el.enemyHp.textContent = `❤ ${state.ai.hp} / ${state.ai.maxHp}`;
    el.playerHp.textContent = `❤ ${state.player.hp} / ${state.player.maxHp}`;
    el.enemyEnergy.textContent = `⚡ ${state.ai.energy} / ${state.ai.maxEnergy}`;
    el.playerEnergy.textContent = `⚡ ${state.player.energy} / ${state.player.maxEnergy}`;
    el.enemyDeckCount.textContent = state.ai.deck.length === 0 ? `0(疲劳${state.ai.fatigue})` : String(state.ai.deck.length);
    el.playerDeckCount.textContent = state.player.deck.length === 0 ? `0(疲劳${state.player.fatigue})` : String(state.player.deck.length);
    el.enemyGraveCount.textContent = String(state.ai.graveyard.length);
    el.playerGraveCount.textContent = String(state.player.graveyard.length);
    el.enemyHandCount.textContent = String(state.ai.hand.length);
    el.playerHandCount.textContent = String(state.player.hand.length);

    const isPlayerTurn = state.activeSide === 'player' && !state.gameOver;
    el.turnIndicator.textContent = `第 ${state.turn} 回合 · ${state.activeSide === 'player' ? '你的回合' : '敌方回合'}`;
    el.btnEndTurn.disabled = !isPlayerTurn;
    el.btnCancelAction.classList.toggle('hidden', !uiSelection);

    // 操作提示
    if (!isPlayerTurn) {
      el.actionHint.textContent = state.gameOver ? '对局已结束' : '深渊领主正在思考并行动...';
    } else if (uiSelection && uiSelection.mode === 'attacker') {
      el.actionHint.textContent = '请选择高亮的敌方随从或敌方英雄发起攻击（可点「取消选定」）';
    } else if (uiSelection && uiSelection.mode === 'target_card') {
      el.actionHint.textContent = `正在施放【${uiSelection.card.name}】：请点击高亮的合法目标`;
    } else {
      el.actionHint.textContent = '点击手牌出牌，或点击己方绿色高亮随从发起攻击';
    }

    // 计算当前合法目标高亮
    let validTargets = [];
    if (isPlayerTurn && uiSelection) {
      if (uiSelection.mode === 'target_card') {
        validTargets = getValidTargetsForCard('player', uiSelection.card);
      } else if (uiSelection.mode === 'attacker') {
        const taunts = getEnemyTaunts('ai');
        if (taunts.length > 0) {
          validTargets = taunts.map(t => ({ sideKey: 'ai', uid: t.uid }));
        } else {
          validTargets = [
            { sideKey: 'ai', uid: null },
            ...state.ai.board.map(m => ({ sideKey: 'ai', uid: m.uid }))
          ];
        }
      }
    }
    const isTargetValid = (sk, uid) => validTargets.some(t => t.sideKey === sk && t.uid === uid);

    el.enemyHero.classList.toggle('valid-target', isTargetValid('ai', null));
    el.playerHero.classList.toggle('valid-target-friendly', isTargetValid('player', null));

    // 敌方手牌（卡背）
    el.enemyHand.innerHTML = '';
    for (let i = 0; i < state.ai.hand.length; i++) {
      const back = document.createElement('div');
      back.className = 'card-back';
      el.enemyHand.appendChild(back);
    }

    // 敌方战场
    el.enemyBoard.innerHTML = '';
    state.ai.board.forEach(m => {
      const cardEl = renderCardElement(m, {
        isBoard: true,
        uid: m.uid,
        canAttack: false,
        validTarget: isTargetValid('ai', m.uid),
        validFriendly: false
      });
      cardEl.addEventListener('click', () => onBoardMinionClick('ai', m.uid));
      el.enemyBoard.appendChild(cardEl);
    });

    // 己方战场
    el.playerBoard.innerHTML = '';
    state.player.board.forEach(m => {
      const canAtk = isPlayerTurn && m.canAttack && !m.attackedThisTurn && m.attack > 0;
      const isSel = uiSelection && uiSelection.mode === 'attacker' && uiSelection.uid === m.uid;
      const cardEl = renderCardElement(m, {
        isBoard: true,
        uid: m.uid,
        canAttack: canAtk,
        selected: isSel,
        validTarget: isTargetValid('player', m.uid),
        validFriendly: true
      });
      cardEl.addEventListener('click', () => onBoardMinionClick('player', m.uid));
      el.playerBoard.appendChild(cardEl);
    });

    // 己方手牌
    el.playerHand.innerHTML = '';
    state.player.hand.forEach((c, idx) => {
      const chk = validatePlayCard('player', idx);
      const isSel = uiSelection && uiSelection.mode === 'target_card' && uiSelection.handIndex === idx;
      const cardEl = renderCardElement(c, {
        isBoard: false,
        playable: isPlayerTurn && chk.ok,
        unplayable: !isPlayerTurn || !chk.ok,
        selected: isSel
      });
      cardEl.addEventListener('click', () => onHandCardClick(idx));
      el.playerHand.appendChild(cardEl);
    });
  }

  // ==================== 初始化标题屏与事件绑定 ====================
  function initStaticUI() {
    // 牌库选择
    el.deckOptions.innerHTML = '';
    DECK_PRESETS.forEach(preset => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'deck-opt' + (preset.id === selectedDeckId ? ' selected' : '');
      btn.dataset.deckId = preset.id;
      btn.innerHTML = `<div class="deck-opt-name">${preset.name}</div><div class="deck-opt-desc">${preset.desc}</div>`;
      btn.addEventListener('click', () => {
        selectedDeckId = preset.id;
        document.querySelectorAll('.deck-opt').forEach(b => b.classList.toggle('selected', b.dataset.deckId === selectedDeckId));
      });
      el.deckOptions.appendChild(btn);
    });

    // 五大阵营介绍条 & 规则弹窗阵营列表
    el.titleFactionStrip.innerHTML = '';
    el.rulesFactionsList.innerHTML = '';
    Object.values(FACTIONS).forEach(f => {
      const stripItem = document.createElement('div');
      stripItem.className = 'faction-pill-card';
      stripItem.style.setProperty('--fc', f.color);
      stripItem.style.setProperty('--fa', f.accent);
      stripItem.innerHTML = `<h4>${f.title}（${f.name}）</h4><p>${f.desc}</p>`;
      el.titleFactionStrip.appendChild(stripItem);

      const ruleItem = document.createElement('div');
      ruleItem.className = 'rules-faction-item';
      ruleItem.style.setProperty('--fc', f.color);
      ruleItem.style.setProperty('--fa', f.accent);
      const factionCards = CARDS.filter(c => c.faction === f.id).map(c => c.name).join('、');
      ruleItem.innerHTML = `<strong>${f.title}（${f.name}）</strong><div>${f.desc}</div><div style="opacity:.78;margin-top:3px">代表卡：${factionCards}</div>`;
      el.rulesFactionsList.appendChild(ruleItem);
    });

    // 按钮绑定
    document.getElementById('btn-start-game').addEventListener('click', startNewGame);
    document.getElementById('btn-play-again').addEventListener('click', startNewGame);
    document.getElementById('btn-restart-battle').addEventListener('click', startNewGame);

    const openRules = () => el.modalRules.classList.remove('hidden');
    const closeRules = () => el.modalRules.classList.add('hidden');
    document.getElementById('btn-open-rules-title').addEventListener('click', openRules);
    document.getElementById('btn-rules-battle').addEventListener('click', openRules);
    document.getElementById('btn-close-rules').addEventListener('click', closeRules);
    el.modalRules.addEventListener('click', e => { if (e.target === el.modalRules) closeRules(); });

    const backToTitle = () => {
      clearPendingTimers();
      matchToken++;
      el.screenBattle.classList.remove('active');
      el.screenResult.classList.remove('active');
      el.screenTitle.classList.add('active');
    };
    document.getElementById('btn-back-title').addEventListener('click', backToTitle);
    document.getElementById('btn-result-title').addEventListener('click', backToTitle);

    const btnSound = document.getElementById('btn-sound-toggle');
    btnSound.addEventListener('click', () => {
      const on = SFX.toggle();
      btnSound.textContent = on ? '音效:开' : '音效:关';
    });

    el.btnEndTurn.addEventListener('click', () => endTurn('player'));
    el.btnCancelAction.addEventListener('click', () => {
      uiSelection = null;
      render();
    });

    el.enemyHero.addEventListener('click', () => onHeroClick('ai'));
    el.playerHero.addEventListener('click', () => onHeroClick('player'));
  }

  // 供自动化测试读取只读状态（不干扰正常对局）
  window.__BLOODMOON__ = {
    getState: () => state,
    getCards: () => CARDS,
    getFactions: () => FACTIONS,
    getKeywords: () => KEYWORDS
  };

  initStaticUI();
})();
