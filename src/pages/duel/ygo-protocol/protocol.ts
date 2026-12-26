import { toRaw } from 'vue';
import lodash from 'lodash';
import { YGOProYrp3d } from 'ygopro-yrp3d-encode';
import { rollDice } from '@jwyxym/dice';
import { rollCoin } from '@jwyxym/coin';

import mainGame from '@/script/game';
import invoke from '@/script/invoke';
import { I18N_KEYS } from '@/script/language/i18n';
import { KEYS } from '@/script/constant';
import { TYPE } from '@/script/card';
import voice from '@/script/voice';

import { toast } from '@/pages/toast/toast';
import connect from '@/pages/duel/connect';
import { duel } from '@/pages/duel/scene/scene';
import { chat, ChatMsg } from '@/pages/duel/log/chat';
import { HISTORY, history } from '@/pages/duel/log/history/history';
import { phase } from '@/pages/duel/scene/phase';
import Client_Card from '@/pages/duel/scene/client_card';
import Plaid from '@/pages/duel/scene/plaid';

import Msg from './msg';
import { ERROR, STOC, MSG, HINT, LOCATION, CTOS, PLAYERCHANGE, QUERY, COMMAND, POS, DESC, OPCODE, REASON } from './network';
import { type Udp } from './udp';

const SERVER = mainGame.get.text(I18N_KEYS.SERVER);

type Protocol_Func = (msg : Msg, send : (msg : Msg) => Promise<void>) => Promise<void> | ((msg : Msg) => Promise<void>) | (() => Promise<void>);

class Protocol {
	private sound = async (key : string) : Promise<void> => {
		if (connect.replaying)
			return;
		await voice.play.sound_effect(key);
	};

	heartbeat = {
		timer : undefined as ReturnType<typeof setTimeout> | undefined,
		socket : undefined as Udp | undefined,
		phase : undefined as 'send_ping' | 'wait_pong' | 'wait_ping' | undefined,
		generation : 0,
		stop : () : void => {
			clearTimeout(this.heartbeat.timer);
			this.heartbeat.timer = undefined;
			if (this.heartbeat.socket?.on_heartbeat_end === this.heartbeat.stop)
				this.heartbeat.socket.on_heartbeat_end = undefined;
			this.heartbeat.socket = undefined;
			this.heartbeat.phase = undefined;
			this.heartbeat.generation ++;
		},
		fail : async () : Promise<void> => {
			const socket = this.heartbeat.socket;
			this.heartbeat.stop();
			await socket?.disconnect();
		},
		send : async (opcode : number) : Promise<void> => {
			const socket = this.heartbeat.socket;
			const generation = this.heartbeat.generation;
			if (!socket) return;
			try {
				await socket.send(new Msg().write.uint8(opcode));
			} catch {
				if (generation === this.heartbeat.generation)
					await this.heartbeat.fail();
			}
		},
		wait : (phase : 'send_ping' | 'wait_pong' | 'wait_ping', delay : number) : void => {
			clearTimeout(this.heartbeat.timer);
			this.heartbeat.phase = phase;
			this.heartbeat.timer = setTimeout(() => {
				if (phase === 'send_ping') {
					// 先开始等待，避免发送完成前收到 PONG 的竞态。
					this.heartbeat.wait('wait_pong', 15000);
					void this.heartbeat.send(CTOS.PING);
				} else {
					void this.heartbeat.fail();
				}
			}, delay);
		},
	};
	event : string;
	current_msg ?: Msg;
	current_protocol : number;
	select_hint ?: number;
	last_select_hint : number;
	chain_code : number;
	turn_player : number;
	attack_code : number;
	match_kill : number;
	need_update : boolean;
	replay : YGOProYrp3d;
	constructor () {
		this.event = '';
		this.current_protocol = 0;
		this.last_select_hint = 0;
		this.chain_code = 0;
		this.turn_player = 0;
		this.attack_code = 0;
		this.match_kill = 0;
		this.need_update = false;
		this.replay = new YGOProYrp3d();
		
		this.msg.set(MSG.SELECT_DISFIELD, this.msg.get(MSG.SELECT_PLACE)!);
		this.msg.set(MSG.CHAIN_DISABLED, this.msg.get(MSG.CHAIN_NEGATED)!);
		this.msg.set(MSG.PAY_LPCOST, this.msg.get(MSG.DAMAGE)!);
	};
	server_msg = (str : string) => new ChatMsg(SERVER, str, mainGame.get.avatar(2));
	hint = (msg : ChatMsg | string, player ?: number, players : Array<{
		name : string;
		status : boolean;
		avatar : string;
	}> = connect.wait.players) => {
		msg = msg instanceof ChatMsg ? msg : player ? new ChatMsg(players[player].name, msg, players[player].avatar) : this.server_msg(msg);
		if (!connect.replaying && !connect.chat.show)
			toast.info((connect.wait.players.find(i => i.name === msg.name)
					? msg.name + (msg.name.length > 0 ? ': ' : '')
					: ''
				) + msg.msg
			);
		chat.push(msg);
	};
	error = (msg : ChatMsg | string) => {
		msg = msg instanceof ChatMsg ? msg : this.server_msg(msg);
		if (!connect.replaying && !connect.chat.show)
			toast.info(SERVER + ': ' + msg.msg);
		chat.push(msg);
	};
	to = {
		player : (player : number) : 0 | 1 => {
			player = player > 0 ? 1 : 0;
			return (connect.duel.is_first ? player : 1 - player) as 0 | 1 ;
		}
	};
	get = {
		card : (tp : number, loc : number, seq : number, ct : number = 0) : Client_Card | undefined => {
			const cards = duel.get.cards()
				.find(i =>
					(i.owner === tp || tp === 2)
					&& i.location === (loc & 0x7f)
					&& i.seq === seq
				);
			return loc & LOCATION.OVERLAY ?
				cards?.overlays?.[ct]
				: cards;
		},
		response : (i : number, command : number) : number => {
			switch (command) {
				case COMMAND.SUMMON:
					return i << 16;
				case COMMAND.ATTACK:
				case COMMAND.SPSUMMON:
					return (i << 16) + 1;
				case COMMAND.REPOS:
					return (i << 16) + 2;
				case COMMAND.MSET:
					return (i << 16) + 3;
				case COMMAND.SSET:
					return (i << 16) + 4;
				case COMMAND.ACTIVATE:
					return (i << 16) + (this.current_protocol === MSG.SELECT_BATTLECMD ? 0 : 5);
				case COMMAND.PHASE:
					const map : Map<number, number> = new Map([
						[I18N_KEYS.DUEL_PHASE_END, 3 + (this.current_protocol - 10) * 4],
						[I18N_KEYS.DUEL_PHASE_MAIN2, 2],
						[I18N_KEYS.DUEL_PHASE_BATTLE, 6],
					]);
					return map.get(i) ?? 0;
				default:
					return 0;
			}
		}
	};
	update = {
		card : (msg : Msg, card : Client_Card) : Array<[Client_Card | undefined, number]> => {
			const flag = msg.read.int32();
			const result : Array<[Client_Card | undefined, number]> = [];
			if (!flag) {
				card.clear.self();
				return [];
			}
			if (flag & QUERY.CODE) {
				const code = msg.read.int32();
				if (!code) {
					card.clear.self();
					return [];
				}
				if (card.id !== code)
					result.push([card, code]);
			}
			if (flag & QUERY.POSITION) {
				const pdata = msg.read.int32();
				if (pdata === undefined) return result;
				const pos = (pdata >> 24) & 0xff;
				if (card.location & (LOCATION.EXTRA | LOCATION.REMOVED))
					card.set.pos(pos & POS.FACEUP
						? POS.FACEUP_ATTACK
						: POS.FACEDOWN_ATTACK
					);
				else if (card.location === LOCATION.HAND)
					card.set.public(!!(pos & POS.FACEUP));
				else
					card.set.pos(pos);
			}
			if (flag & QUERY.ALIAS) {
				const alias = msg.read.int32();
				if (alias === undefined) return result;
				card.set.alias(alias);
				result.push([undefined, alias]);
			}
			if (flag & QUERY.TYPE)
				card.set.type(msg.read.int32() ?? 0);
			if (flag & QUERY.LEVEL) {
				const lv = msg.read.int32();
				if (lv === undefined) return result;
				card.set.level(lv);
			}
			if (flag & QUERY.RANK) {
				const rank = msg.read.int32();
				if (rank === undefined) return result;
				card.set.rank(rank);
			}
			if (flag & QUERY.ATTRIBUTE)
				card.set.attribute(msg.read.int32() ?? 0);
			if (flag & QUERY.RACE)
				card.set.race(msg.read.int32() ?? 0);
			if (flag & QUERY.ATTACK)
				card.set.atk(msg.read.int32() ?? 0);
			if (flag & QUERY.DEFENSE)
				card.set.def(msg.read.int32() ?? 0);
			if (flag & QUERY.BASE_ATTACK)
				msg.index += 4;
			if (flag & QUERY.BASE_DEFENSE)
				msg.index += 4;
			if (flag & QUERY.REASON)
				msg.index += 4;
			if (flag & QUERY.REASON_CARD)
				msg.index += 4;
			if (flag & QUERY.EQUIP_CARD) {
				const tp = this.to.player(msg.read.uint8() ?? 0);
				const loc = msg.read.uint8();
				const seq = msg.read.uint8();
				msg.index ++;
				if (loc === undefined || seq === undefined) return result;
				const c = this.get.card(tp, loc, seq);
				if (c)
					card.set.equip(c);
			}
			if (flag & QUERY.TARGET_CARD) {
				const len = msg.read.int32();
				msg.index += 4 * (len ?? 0);
			}
			if (flag & QUERY.OVERLAY_CARD) {
				const ct = msg.read.int32();
				if (ct === undefined) return result;
				card.set.overlay(ct);
				const cards = card.overlays;
				for (let i = 0; i < ct; i ++) {
					if (i >= cards.length)
						cards.push(duel.add.card(card.owner,
							card.location & LOCATION.OVERLAY,
							card.seq,
							POS.FACEUP_ATTACK));
					const c = cards[i];
					const code = msg.read.int32();
					if (code === undefined) return result;
					result.push([c, code]);
					c
						.set.status(0)
						.set.overlay(ct - (i + 1));
				}
			}
			if (flag & QUERY.COUNTERS) {
				const ct = msg.read.int32() ?? 0;
				for (let i = 0; i < ct; i ++) {
					const ctype = msg.read.uint16();
					const ccount = msg.read.uint16();
					if (ctype === undefined || ccount === undefined) return result;
					card.set.counter(ctype, ccount, false);
				}
			}
			if (flag & QUERY.OWNER)
				msg.index += 4;
			if (flag & QUERY.STATUS) {
				const status = msg.read.int32();
				if (status === undefined) return result;
				card.set.status(status);
			}
			if (flag & QUERY.LSCALE) {
				const scale = msg.read.int32();
				if (scale === undefined) return result;
				card.set.scale(scale);
			}
			if (flag & QUERY.RSCALE)
				msg.index += 4;
			if (flag & QUERY.LINK) {
				const link = msg.read.int32();
				if (link === undefined) return result;
				card.set.link(link);
				msg.index += 4;
			}
			return result;
		},
		codes : async (codes : Array<[Client_Card | undefined, number]>) : Promise<void> => {
			await mainGame.load.pic(codes.map(i => i[1]));
			codes.forEach(i => i[0]?.set.id(i[1]));
		}
	}
	read = async (msg : Msg, send : (msg : Msg) => Promise<void>) : Promise<void> => {
		const protocol = msg.read.uint8()!;
		if (protocol === undefined)
			return;
		if (import.meta.env.DEV)
			console.log((() => {
				for (const key in STOC) {
					if (Object.prototype.hasOwnProperty.call(STOC, key)
						&& STOC[key as keyof typeof STOC] === protocol)
						return key;
				}
				return undefined;
			})());
		const send_message = async (response : Msg) : Promise<void> => {
			if (response.index > 0 && response.content[0] === CTOS.RESPONSE)
				connect.duel.player[0].time_on = false;
			await send(response);
		};
		await this.stoc.get(protocol)?.(msg, send_message);
	};
	stoc = new Map<number, Protocol_Func>([
		[STOC.GAME_MSG, async (msg : Msg, send : (msg : Msg) => Promise<void>) => {
			if (!connect.replaying)
				this.replay.push(msg.to_end().content);
			const protocol = msg.read.uint8();
			if (protocol === undefined)
				return;
			connect.duel.player[1].time_on = false;
			if (protocol !== MSG.SELECT_SUM && !connect.duel.select.cards.show)
				connect.duel.select.cards.validate = undefined;

			if (import.meta.env.DEV)
				console.log((() => {
					for (const key in MSG) {
						if (Object.prototype.hasOwnProperty.call(MSG, key)
							&& MSG[key as keyof typeof MSG] === protocol)
							return key;
					}
					return undefined;
				})());

			if (protocol !== MSG.RETRY) {
				this.current_protocol = protocol;
				this.current_msg = msg.to_end();
			}
			if (protocol === MSG.UPDATE_DATA)
				this.need_update = true;
			else if (this.need_update) {
				await duel.update();
				this.need_update = false;
			}
			if (__WEB__ || connect.replaying)
				await this.msg.get(protocol)?.(msg.to_end(), send);
			else {
				const extend = (await import('./extend')).default;
				await Promise.all([
					this.msg.get(protocol)?.(msg.to_end(), send),
					extend.get(protocol)?.(msg.to_end())
				]);
			}
			const card = toRaw(connect.duel.card);
			if (card instanceof Client_Card && card.info_dirty) {
				card.info_dirty = false;
				connect.duel.card_info_version ++;
			}
		}],
		[STOC.ERROR_MSG, async (msg : Msg) => {
			const protocol = msg.read.uint8();
			msg.index += 3;
			const code = msg.read.int32();
			if (protocol === undefined || code === undefined)
				return;
			switch (protocol) {
				case ERROR.DECKERROR:
					const flag = code >> 28;
					const id = code & mainGame.max_card_id;
					let str;
					switch (flag) {
						case ERROR.LFLIST:
							str = mainGame.get.strings.system(1407, mainGame.get.name(id));
							break;
						case ERROR.OCGONLY:
							str = mainGame.get.strings.system(1413, mainGame.get.name(id));
							break;
						case ERROR.TCGONLY:
							str = mainGame.get.strings.system(1414, mainGame.get.name(id));
							break;
						case ERROR.UNKNOWNCARD:
							str = mainGame.get.strings.system(1415, [mainGame.get.name(id), id]);
							break;
						case ERROR.CARDCOUNT:
							str = mainGame.get.strings.system(1416,mainGame.get.name(id));
							break;
						case ERROR.MAINCOUNT:
							str = mainGame.get.strings.system(1417, id);
							break;
						case ERROR.EXTRACOUNT:
							str = mainGame.get.strings.system(id > 0 ? 1418 : 1420, mainGame.get.name(id));
							break;
						case ERROR.SIDECOUNT:
							str = mainGame.get.strings.system(1419, id);
							break;
						default:
							str = mainGame.get.text(I18N_KEYS.UNKNOW);
							break;
					}
					connect.wait.deck.result?.(str);
					this.error(str);
					break;
			}
		}],
		[STOC.SELECT_HAND, async () => {
			connect.duel.rps.head = CTOS.HAND_RESULT;
			connect.duel.rps.show = true;
		}],
		[STOC.SELECT_TP, async (_, send : (msg : Msg) => Promise<void>) => {
			connect.duel.rps.show = false;
			connect.duel.select.option.array = [
				I18N_KEYS.SERVER_PLAYER_FIRST,
				I18N_KEYS.SERVER_PLAYER_NEXT
			].map(i => mainGame.get.text(i));
			connect.duel.select.option.title = mainGame.get.text(I18N_KEYS.SERVER_PLAYER_SELECT);
			connect.duel.select.option.confirm = undefined;
			connect.response = async (v : number) => {
				await send(new Msg()
					.write.uint8(CTOS.TP_RESULT)
					.write.uint8(1 - v)
				);
				connect.duel.select.option.show = false;
			}
			connect.duel.select.option.show = true;
		}],
		[STOC.HAND_RESULT, async (msg : Msg) => {
			const res = [msg.read.uint8(), msg.read.uint8()];
			if (res[0] === undefined || res[1] === undefined)
				return;
			let key : number;
			if (res[0] === res[1])
				key = I18N_KEYS.SERVER_RPS_BYE;
			else {
				key = res[0] === res[1] + 1 || res[0] === res[1] - 2
					? I18N_KEYS.SERVER_RPS_WIN
					: I18N_KEYS.SERVER_RPS_LOSE;
				connect.duel.rps.show = false;
			}
			this.hint(mainGame.get.text(key));
		}],
		[STOC.CHANGE_SIDE, async () => {
			connect.state = 3;
		}],
		[STOC.WAITING_SIDE, async () => {
			if (connect.state === 2)
				connect.state = 4;
		}],
		[STOC.DECK_COUNT, async (msg : Msg) => {
			const self_main = msg.read.uint16() ?? 0;
			const self_ex = msg.read.uint16() ?? 0;
			const self_side = msg.read.uint16() ?? 0;
			const oppo_main = msg.read.uint16() ?? 0;
			const oppo_ex = msg.read.uint16() ?? 0;
			const oppo_side = msg.read.uint16() ?? 0;
			this.hint(mainGame.get.text(I18N_KEYS.DUEL_DECK_COUNT,
				[mainGame.get.text(I18N_KEYS.DUEL_PLAYER_SELF), self_main, self_ex, self_side]
			));
			this.hint(mainGame.get.text(I18N_KEYS.DUEL_DECK_COUNT,
				[mainGame.get.text(I18N_KEYS.DUEL_PLAYER_OPPO), oppo_main, oppo_ex, oppo_side]
			));
			history.push(HISTORY.DECK_COUNT, {
				self : true,
				cards : [],
				number : `${self_main} - ${self_ex} - ${self_side}`
			});
			history.push(HISTORY.DECK_COUNT, {
				self : false,
				cards : [],
				number : `${oppo_main} - ${oppo_ex} - ${oppo_side}`
			});
		}],
		[STOC.JOIN_GAME, async (msg : Msg) => {
			if (connect.protocol?.kind === 'udp') {
				connect.timeout.stop();
				connect.state = 1;
			}
			connect.wait.info.lflist = msg.read.uint32() ?? 0;
			connect.wait.info.rule = msg.read.uint8() ?? 0;
			connect.wait.info.mode = msg.read.uint8() ?? 0;
			connect.wait.info.duel_rule = msg.read.uint8() ?? 0;
			connect.wait.info.no_check_deck = (msg.read.uint8() ?? 1) === 0;
			connect.wait.info.no_shuffle_deck = (msg.read.uint8() ?? 1) === 0;
			msg.index += 3;
			connect.wait.info.start_lp = msg.read.int32() ?? 8000;
			connect.wait.info.start_hand = msg.read.uint8() ?? 5;
			connect.wait.info.draw_count = msg.read.uint8() ?? 1;
			connect.wait.info.time_limit = msg.read.uint16() ?? 240;
			if (connect.wait.info.mode & 2) {
				connect.wait.players[0].avatar = mainGame.get.avatar(0);
				connect.wait.players[1].avatar = mainGame.get.avatar(0);
				connect.wait.players[2].avatar = mainGame.get.avatar(1);
				connect.wait.players[3].avatar = mainGame.get.avatar(1);
			} else {
				connect.wait.players[0].avatar = mainGame.get.avatar(0);
				connect.wait.players[1].avatar = mainGame.get.avatar(1);
			}
		}],
		[STOC.TYPE_CHANGE, async (msg : Msg) => {
			const type = msg.read.uint8();
			if (type === undefined) return;
			connect.wait.self.is_host = !!((type >> 4) & 0xf);
			connect.wait.self.position = type & 0xf;
		}],
		[STOC.LEAVE_GAME, async () => {
			if (connect.protocol?.kind === 'udp')
				await connect.protocol.disconnect(true);
		}],
		[STOC.DUEL_START, async () => {
			connect.state = 2;
		}],
		[STOC.DUEL_END, async () => {
			connect.duel.player[0].time_on = false;
			connect.duel.player[1].time_on = false;
		}],
		[STOC.TIME_LIMIT, async (msg : Msg, send : (msg: Msg) => Promise<void>) => {
			const player : number | undefined = msg.read.uint8();
			msg.index ++;
			const time : number | undefined = msg.read.uint16();
			if (player === undefined || player > 1 || time === undefined)
				return;
			const local_player : 0 | 1 = this.to.player(player);
			connect.duel.player[local_player].time = time * 1000;
			connect.duel.player[local_player].time_on = true;
			connect.duel.player[1 - local_player].time_on = false;
			if (!local_player)
				await send(new Msg()
					.write.uint8(CTOS.TIME_CONFIRM));
		}],
		[STOC.CHAT, async (msg : Msg) => {
			const player = msg.read.uint16();
			const str = msg.read.str(msg.length - msg.index);
			if (player === undefined || str === undefined)
				return;
			const players = connect.state < 2 || connect.duel.is_first ? connect.wait.players
				: connect.wait.info.mode & 2 ? [connect.wait.players[2],
					connect.wait.players[3],
					connect.wait.players[0],
					connect.wait.players[1]
				] : [connect.wait.players[1], connect.wait.players[0]];
			if (player < 4) {
				if (mainGame.get.system(KEYS.SETTING_CHK_HIDDEN_CHAT))
					return;
				if (connect.wait.players[connect.wait.self.position] !== players[player])
					this.hint(str, player, players);
				else chat.push(new ChatMsg(players[player].name, str, players[player].avatar, true));
			}
			else if (player === 9)
				this.error(`[Script Error]: ${str}`);
			else if ((player < 11 || player > 19) && player !== 8)
				this.hint(new ChatMsg(mainGame.get.text(I18N_KEYS.SERVER_WATCHER), str, mainGame.get.avatar(3)));
			else this.hint(str);
		}],
		[STOC.HS_PLAYER_ENTER, async (msg : Msg) => {
			const name = msg.read.str(40);
			const player = msg.read.uint8();
			if (player === undefined || name === undefined)
				return;
			await Promise.all([
				this.sound(KEYS.SOUND_EFFECT_PLAYERENTER),
				(async () => {
					connect.wait.players[player].name = mainGame.get.system(KEYS.SETTING_CHK_HIDDEN_NAME)
						&& connect.wait.self.position !== player ? mainGame.get.text(I18N_KEYS.HIDDEN_NAME)
						: name;
				})()
			]);
		}],
		[STOC.HS_PLAYER_CHANGE, async (msg : Msg) => {
			const ct = msg.read.uint8();
			if (ct === undefined) return;
			const state = ct & 0xf;
			const player = (ct >> 4) & 0xf;
			switch (state) {
				case PLAYERCHANGE.OBSERVE:
					connect.wait.players[player].name = '';
					connect.wait.players[player].status = false;
					connect.wait.info.watch ++;
					break;
				case PLAYERCHANGE.READY:
					connect.wait.players[player].status = true;
					connect.wait.deck.result?.(true);
					break;
				case PLAYERCHANGE.NOTREADY:
					connect.wait.players[player].status = false;
					break;
				case PLAYERCHANGE.LEAVE:
					connect.wait.players[player].name = '';
					connect.wait.players[player].status = false;
					break;
				default:
					await Promise.all([
						this.sound(KEYS.SOUND_EFFECT_PLAYERENTER),
						(async () => {
							if (state < 4) {
								connect.wait.players[state].name = connect.wait.players[player].name;
								connect.wait.players[state].status = connect.wait.players[player].status;
								connect.wait.players[player].name = '';
								connect.wait.players[player].status = false;
							}
						})()
					]);
					break;
			}
		}],
		[STOC.HS_WATCH_CHANGE, async (msg : Msg) => {
			connect.wait.info.watch = msg.read.uint16() ?? 0;
		}],
		[STOC.TEAMMATE_SURRENDER, async () => {
			const str = mainGame.get.strings.system(1355);
			this.hint(str);
		}],
		[STOC.PING, async (msg : Msg) => {
			if (connect.protocol?.kind !== 'udp')
				return;
			const socket = toRaw(connect.protocol) as Udp;
			if (!socket.address)
				return;
			const first_ping : boolean = this.heartbeat.socket !== socket;
			if (first_ping) {
				this.heartbeat.stop();
				this.heartbeat.socket = socket;
				socket.on_heartbeat_end = this.heartbeat.stop;
			}
			if (msg.index !== msg.length)
				return await this.heartbeat.fail();
			if (first_ping && connect.timeout.timer !== undefined)
				connect.timeout.start(10000);
			if (!this.heartbeat.phase
				|| this.heartbeat.phase === 'wait_ping'
			)
				this.heartbeat
					.wait('send_ping', 5000);
			await this.heartbeat.send(CTOS.PONG);
		}],
		[STOC.PONG, async (msg : Msg) => {
			if (!this.heartbeat.socket
				|| toRaw(connect.protocol!) !== this.heartbeat.socket
			)
				return;
			if (msg.index !== msg.length)
				return await this.heartbeat.fail();
			if (this.heartbeat.phase === 'wait_pong')
				this.heartbeat.wait('wait_ping', 20000);
		}]
	]);
	msg = new Map<number, Protocol_Func>([
		[MSG.RETRY, async (msg : Msg, send : (msg : Msg) => Promise<void>) => {
			if (!this.current_msg) return;
			const last_msg = msg.read.uint8();
			const desc = (() => {
				switch (last_msg) {
					case MSG.ANNOUNCE_CARD:
						return 1422;
					case MSG.ANNOUNCE_ATTRIB:
						return 1423;
					case MSG.ANNOUNCE_RACE:
						return 1424;
					case MSG.ANNOUNCE_NUMBER:
						return 1425;
					case MSG.SELECT_EFFECTYN:
					case MSG.SELECT_YESNO:
					case MSG.SELECT_OPTION:
						return 1426;
					case MSG.SELECT_CARD:
					case MSG.SELECT_UNSELECT_CARD:
					case MSG.SELECT_TRIBUTE:
					case MSG.SELECT_SUM:
					case MSG.SORT_CARD:
						return 1427;
					case MSG.SELECT_CHAIN:
						return 1428;
					case MSG.SELECT_PLACE:
					case MSG.SELECT_DISFIELD:
						return 1429;
					case MSG.SELECT_POSITION:
						return 1430;
					case MSG.SELECT_COUNTER:
						return 1431;
					default:
						return 1421;
				}
			})();
			if (connect.protocol?.kind !== 'replay')
				this.hint(mainGame.get.desc(desc));
			await this.msg.get(this.current_protocol)?.(this.current_msg, send);
		}],
		[MSG.HINT, async (msg : Msg) => {
			const type = msg.read.uint8();
			const player = this.to.player(msg.read.uint8() ?? 0);
			const content = msg.read.uint32();
			if (type === undefined || content === undefined)
				return;
			switch (type) {
				case HINT.EVENT:
					this.event = mainGame.get.desc(content);
					break;
				case HINT.MESSAGE:
					this.hint(mainGame.get.desc(content));
					break;
				case HINT.SELECTMSG:
					this.select_hint = content;
					this.last_select_hint = content;
					break;
				case HINT.OPSELECTED:
					this.hint(mainGame.get.strings.system(1510, mainGame.get.desc(content)), player);
					break;
				case HINT.EFFECT:
					break;
				case HINT.RACE:
					this.hint(mainGame.get.strings.system(1511, mainGame.get.strings.race(content)), player);
					break;
				case HINT.ATTRIB:
					this.hint(mainGame.get.strings.system(1511, mainGame.get.strings.attribute(content)), player);
					break;
				case HINT.CODE:
					this.hint(mainGame.get.strings.system(1511, mainGame.get.name(content)), player);
					await mainGame.load.pic([content]);
					await connect.duel.hint(content);
					break;
				case HINT.NUMBER:
					this.hint(mainGame.get.strings.system(1512, content), player);
					break;
				case HINT.CARD:
					await mainGame.load.pic([content]);
					await connect.duel.hint(content);
					break;
				case HINT.ZONE:
					break;
				case HINT.DIALOG:
					this.hint(mainGame.get.desc(content), player);
					break;
			}
		}],
		[MSG.START, async (msg : Msg) => {
			if (connect.state !== 2) {
				duel.await = new Promise<void>((r) => duel.resolve = r);
				connect.state = 2;
				await duel.await;
			}
			const playertype = msg.read.uint8();
			if (playertype === undefined)
				return;
			msg.index ++;
			connect.duel.is_first = !(playertype & 0xf);
			if (playertype & 0xf0)
				connect.wait.self.position = 7;
			const players = (() => {
				const p = connect.wait.self.position > 3 ? 0 : connect.wait.self.position;
				if (connect.wait.info.mode & 2) {
					const i = [
						[[2, 1], [0, 3]],
						[[3, 0], [2, 1]]
					];
					const [self, oppo] = i[Number(p > 1)][Number(connect.duel.is_first)];
					return [
						connect.wait.players[self],
						connect.wait.players[oppo]
					];
				} else
					return [
						connect.wait.players[p],
						connect.wait.players[1 - p]
					];
			})();
			connect.duel.player[0].lp = msg.read.uint32() ?? 0;
			connect.duel.player[1].lp = msg.read.uint32() ?? 0;
			if (connect.protocol?.kind !== 'replay') {
				connect.duel.player[0].name = players[0].name;
				connect.duel.player[1].name = players[players.length - 1].name;
			}
			connect.duel.player[0].time = connect.wait.info.time_limit * 1000;
			connect.duel.player[1].time = connect.wait.info.time_limit * 1000;
			connect.duel.player[0].index = 0;
			connect.duel.player[1].index = players.length - 1;
			this.replay.name0 = connect.duel.player[0].name;
			this.replay.name0Tag = '---';
			this.replay.name0Current = connect.duel.player[0].name;
			this.replay.name1 = connect.duel.player[1].name;
			this.replay.name1Tag = '---';
			this.replay.name1Current = connect.duel.player[1].name;
			this.replay.masterRule = connect.wait.info.duel_rule;
			const decks = [[msg.read.uint16() ?? 0, msg.read.uint16() ?? 0], [msg.read.uint16() ?? 0, msg.read.uint16() ?? 0]];
			this.select_hint = undefined;
			this.last_select_hint = 0;
			const loc = [LOCATION.DECK, LOCATION.EXTRA];
			if (!connect.duel.is_first)
				decks.reverse();
			decks.forEach((i, tp) => {
				for (let v = 0; v < loc.length; v ++)
					for (let seq = 0; seq < i[v]; seq ++)
						duel.add.card(tp, loc[v], seq);
			});
			await duel.update();
			if (!connect.replaying)
				await voice.play.bgm(KEYS.BATTLE_BGM);
		}],
		[MSG.WIN, async (msg : Msg) => {
			const player = msg.read.uint8();
			const type = msg.read.uint8();
			if (player === undefined ||type === undefined)
				return;
			const key = player === 2 ? I18N_KEYS.DUEL_GAME : this.to.player(player) === 0 ? I18N_KEYS.DUEL_WIN : I18N_KEYS.DUEL_LOSE;
			const message = this.match_kill ? mainGame.get.strings.victory(0xffff, mainGame.get.name(this.match_kill))
				: mainGame.get.strings.victory(type);
			connect.on();
			connect.state = 4;
			connect.duel.win.await = new Promise<string | void>((r) => connect.duel.win.resolve = r);
			connect.duel.win.title = mainGame.get.text(key);
			connect.duel.win.message = message;
			connect.duel.win.show = true;
			const result = await connect.duel.win.await;
			connect.duel.win.resolve = undefined;
			if (result) {
				const name = await invoke.replay.save(result, this.replay.toYrp3d());
				this.replay = new YGOProYrp3d();
				if (name)
					toast.info(mainGame.get.text(I18N_KEYS.REPLAY_SAVE, name));
			}
		}],
		[MSG.UPDATE_DATA, async (msg : Msg) => {
			const tp = this.to.player(msg.read.uint8() ?? 0);
			const location = msg.read.uint8();
			if (location === undefined)
				return;
			let codes : Array<[Client_Card | undefined, number]> = [];
			let cards : Array<Client_Card> = [];
			if (location & LOCATION.ONFIELD) {
				const ct = location === LOCATION.MZONE ? 7 : 8;
				for (let seq = 0; seq < ct; seq ++) {
					const card = this.get.card(tp, location, seq);
					const len = msg.read.uint32();
					if (len === undefined) break;
					const index = msg.index + len - 4;
					if (len > 8 && card) {
						const code = this.update.card(msg, card);
						cards.push(card);
						codes = codes.concat(code);
					}
					msg.index = index;
				}
			} else {
				cards = lodash.sortBy(duel.get.cards()
					.filter(i => i.owner === tp && (i.location & location)),
					i => i.seq
				);
				for (const card of cards) {
					const len = msg.read.uint32();
					if (len === undefined) break;
					const index = msg.index + len - 4;
					if (len > 8 && card) {
						const code = this.update.card(msg, card);
						codes = codes.concat(code);
					}
					msg.index = index;
				}
			}
			await this.update.codes(codes);
		}],
		[MSG.UPDATE_CARD, async (msg : Msg) => {
			const tp = this.to.player(msg.read.uint8() ?? 0);
			const loc = msg.read.uint8();
			const seq = msg.read.uint8();
			const len = msg.read.uint32();
			if (loc === undefined || seq === undefined || len === undefined)
				return;
			const card = this.get.card(tp, loc, seq);
			if (card && len > 8) {
				const codes = this.update.card(msg, card);
				await this.update.codes(codes);
				await card.update();
			}
		}],
		[MSG.SELECT_BATTLECMD, async (msg : Msg, send : (msg : Msg) => Promise<void>) => {
			msg.index ++;
			duel.clear.activate();
			const codes : Array<[Client_Card, number]> = [];
			let ct = msg.read.uint8() ?? 0;
			for (let i = 0; i < ct; i ++) {
				const code = msg.read.int32();
				const tp = this.to.player(msg.read.uint8() ?? 0);
				const loc = msg.read.uint8();
				const seq = msg.read.uint8();
				const desc = msg.read.uint32();
				if (code === undefined || loc === undefined || seq === undefined || desc === undefined)
					return;
				const card = this.get.card(tp, loc, seq);
				if (card) {
					card.set.activate(COMMAND.ACTIVATE, i, desc, true);
					codes.push([card, code]);
				}
			}
			ct = msg.read.uint8() ?? 0;
			for (let i = 0; i < ct; i ++) {
				msg.index += 4;
				const tp = this.to.player(msg.read.uint8() ?? 0);
				const loc = msg.read.uint8();
				const seq = msg.read.uint8();
				msg.index ++;
				if (loc === undefined || seq === undefined)
					return;
				this.get.card(tp, loc, seq)
					?.set.activate(COMMAND.ATTACK, i, undefined, true);
			}
			await this.update.codes(codes);
			if (msg.read.uint8())
				duel.btn?.enable.push(I18N_KEYS.DUEL_PHASE_MAIN2);
			if (msg.read.uint8())
				duel.btn?.enable.push(I18N_KEYS.DUEL_PHASE_END);
			duel.btnable(true);
			await duel.update();
			connect.response = async (i : number, command : number)=> {
				await send(
					new Msg()
						.write.uint8(CTOS.RESPONSE)
						.write.uint32(this.get.response(i, command))
				);
				duel.clear.activate();
			};
		}],
		[MSG.SELECT_IDLECMD, async (msg : Msg, send : (msg : Msg) => Promise<void>) => {
			msg.index ++;
			duel.clear.activate();
			const codes : Array<[Client_Card, number]> = [];
			const commands = [COMMAND.SUMMON, COMMAND.SPSUMMON, COMMAND.REPOS, COMMAND.MSET, COMMAND.SSET, COMMAND.ACTIVATE];
			for (const command of commands) {
				const ct = msg.read.uint8() ?? 0;
				for (let i = 0; i < ct; i ++) {
					if (command === COMMAND.ACTIVATE) {
						const code = msg.read.int32();
						const tp = this.to.player(msg.read.uint8() ?? 0);
						const loc = msg.read.uint8();
						const seq = msg.read.uint8();
						const desc = msg.read.int32();
						if (code === undefined
							|| loc === undefined
							|| seq === undefined
							|| desc === undefined
						)
							return;
						const card = this.get.card(tp, loc, seq);
						if (card) {
							codes.push([card, code]);
							card.set.activate(command, i, desc, true);
						}
					} else {
						const code = msg.read.int32();
						const tp = this.to.player(msg.read.uint8() ?? 0);
						const loc = msg.read.uint8();
						const seq = msg.read.uint8();
						if (code === undefined
							|| loc === undefined
							|| seq === undefined
						)
							return;
						const card = this.get.card(tp, loc, seq);
						if (card) {
							codes.push([card, code]);
							card.set.activate(command, i, undefined, true);
						}
					}
				}
			}
			await this.update.codes(codes);
			if (msg.read.uint8())
				duel.btn?.enable.push(I18N_KEYS.DUEL_PHASE_BATTLE);
			if (msg.read.uint8())
				duel.btn?.enable.push(I18N_KEYS.DUEL_PHASE_END);
			connect.duel.shuffle = !!msg.read.uint8();
			duel.btnable(true);
			await duel.update();
			connect.response = async (i : number, command : number) => {
				await send(
					new Msg()
						.write.uint8(CTOS.RESPONSE)
						.write.uint32(this.get.response(i, command))
				);
				duel.clear.activate();
			};
		}],
		[MSG.SELECT_EFFECTYN, async (msg : Msg, send : (msg : Msg) => Promise<void>) => {
			msg.index ++;
			const code = msg.read.int32();
			const player = this.to.player(msg.read.uint8() ?? 0);
			const loc = msg.read.uint8();
			const seq = msg.read.uint8();
			msg.index ++;
			const desc = msg.read.uint32();
			if (code === undefined
				|| player === undefined
				|| loc === undefined
				|| seq === undefined
				|| desc === undefined)
				return;
			const card = this.get.card(player, loc, seq);
			if (card && card.id !== code)
				await this.update.codes([[card, code]]);
			const title = desc === 0
				? this.event + mainGame.get.strings.system(200, [mainGame.get.location(loc), mainGame.get.name(code)])
				: desc === 221 ? this.event + mainGame.get.strings.system(221, [mainGame.get.location(loc), mainGame.get.name(code)])
					: desc <= mainGame.max_string_id ? mainGame.get.strings.system(desc, mainGame.get.name(code))
						: mainGame.get.desc(desc, mainGame.get.name(code));
			if (card) {
				connect.duel.select.cards.cancelable = true;
				connect.duel.select.cards.cards = [card];
				connect.duel.select.cards.min = 1;
				connect.duel.select.cards.max = 1;
				connect.duel.select.cards.title = title;
				connect.duel.select.cards.selected.length = 0;
				connect.duel.select.cards.confirm = undefined;
				this.select_hint = undefined;
				connect.response = async (i ?: Client_Card) => {
					connect.duel.select.cards.show = false;
					await send(new Msg()
						.write.uint8(CTOS.RESPONSE)
						.write.uint32(Number(!!i))
					);
				};
				connect.duel.select.cards.show = true;
			} else {
				connect.duel.select.confirm.title = title;
				connect.duel.select.confirm.confirm = undefined;
				connect.duel.select.confirm.show = true;
				connect.response = async (i : boolean) => {
					connect.duel.select.confirm.show = false;
					await send(new Msg()
							.write.uint8(CTOS.RESPONSE)
						.write.uint32(Number(i))
					);
				};
			}
		}],
		[MSG.SELECT_YESNO, async (msg : Msg, send : (msg : Msg) => Promise<void>) => {
			msg.index ++;
			const desc = msg.read.uint32();
			if (desc === undefined) return;
			connect.response = async (i : boolean) => {
				connect.duel.select.confirm.show = false;
				await send(new Msg()
						.write.uint8(CTOS.RESPONSE)
					.write.uint32(Number(i))
				);
			};
			connect.duel.select.confirm.title = mainGame.get.desc(desc);
			connect.duel.select.confirm.confirm = undefined;
			connect.duel.select.confirm.show = true;
		}],
		[MSG.SELECT_OPTION, async (msg : Msg, send : (msg : Msg) => Promise<void>) => {
			msg.index ++;
			const ct = msg.read.uint8();
			if (ct === undefined) return;
			const options : Array<string> = [];
			for (let i = 0; i < ct; i ++) {
				const option = msg.read.int32();
				if (option === undefined) return;
				options.push(mainGame.get.desc(option));
			}
			connect.response = async (i : number) => {
				connect.duel.select.option.show = false;
				await send(new Msg()
					.write.uint8(CTOS.RESPONSE)
					.write.uint32(i)
				);
			};
			connect.duel.select.option.array = options;
			connect.duel.select.option.title = mainGame.get.strings.system(this.select_hint ?? 555);
			connect.duel.select.option.confirm = undefined;
			connect.duel.select.option.show = true;
			this.select_hint = undefined;
		}],
		[MSG.SELECT_CARD, async (msg : Msg, send : (msg : Msg) => Promise<void>) => {
			msg.index ++;
			const cancelable = msg.read.uint8();
			const min = msg.read.uint8();
			const max = msg.read.uint8();
			if (cancelable === undefined || min === undefined || max === undefined)
				return;
			const codes : Array<[Client_Card, number]> = [];
			const cards : Array<Client_Card> = [];
			const count = msg.read.uint8() ?? 0;
			for (let i = 0; i < count; i ++) {
				const code = msg.read.int32();
				const tp = this.to.player(msg.read.uint8() ?? 0);
				const loc = msg.read.uint8();
				const seq = msg.read.uint8();
				const ct = msg.read.uint8();
				if (code === undefined
					|| loc === undefined
					|| seq === undefined
					|| ct === undefined
				)
					return;
				const card = loc
					? this.get.card(tp, loc, seq, ct)
					: new Client_Card()
						.set.pos(POS.FACEUP_ATTACK);
				if (card) {
					cards.push(card);
					if (code && card.id !== code)
						codes.push([card, code]);
				}
			}
			await this.update.codes(codes);
			const title = !!this.select_hint ? mainGame.get.desc(this.select_hint)
				: mainGame.get.strings.system(560);
			connect.duel.select.cards.cancelable = !!cancelable;
			connect.duel.select.cards.cards = cards;
			connect.duel.select.cards.min = min;
			connect.duel.select.cards.max = max;
			connect.duel.select.cards.title = title;
			connect.duel.select.cards.selected.length = 0;
			connect.duel.select.cards.confirm = undefined;
			this.select_hint = undefined;
			connect.response = async (i ?: Array<Client_Card> | Client_Card) => {
				connect.duel.select.cards.show = false;
				const msg = new Msg()
					.write.uint8(CTOS.RESPONSE);
				if (Array.isArray(i)) {
					msg.write.uint8(i.length);
					i.forEach(i => msg.write.uint8(
						connect.duel.select.cards.cards
							.indexOf(i)
					));
				} else if (i instanceof Client_Card)
					msg
						.write.uint8(1)
						.write.uint8(connect.duel.select.cards.cards.indexOf(i));
				else
					msg.write.uint32(- 1);
				await send(msg);
			};
			connect.duel.select.cards.show = true;
		}],
		[MSG.SELECT_UNSELECT_CARD, async (msg : Msg, send : (msg : Msg) => Promise<void>) => {
			msg.index ++;
			const finishable = !!msg.read.uint8();
			const cancelable = !!msg.read.uint8();
			const min = msg.read.uint8();
			const max = msg.read.uint8();
			if (min === undefined || max === undefined)
				return;
			const codesI : Array<[Client_Card, number]> = [];
			const cardsI : Array<Client_Card> = [];
			let count = msg.read.uint8() ?? 0;
			for (let i = 0; i < count; i ++) {
				const code = msg.read.int32();
				const tp = this.to.player(msg.read.uint8() ?? 0);
				const loc = msg.read.uint8();
				const seq = msg.read.uint8();
				const ct = msg.read.uint8();
				if (code === undefined || loc === undefined || seq === undefined || ct === undefined)
					return;
				const card = loc
					? this.get.card(tp, loc, seq, ct)
					: new Client_Card()
						.set.pos(POS.FACEUP_ATTACK);
				if (card) {
					cardsI.push(card);
					if (code && card.id !== code)
						codesI.push([card, code]);
				}
			}
			const codesII : Array<[Client_Card, number]> = [];
			const cardsII : Array<Client_Card> = [];
			count = msg.read.uint8() ?? 0;
			for (let i = 0; i < count; i ++) {
				const code = msg.read.int32();
				const tp = this.to.player(msg.read.uint8() ?? 0);
				const loc = msg.read.uint8();
				const seq = msg.read.uint8();
				const ct = msg.read.uint8();
				if (code === undefined || loc === undefined || seq === undefined || ct === undefined)
					return;
				const card = loc
					? this.get.card(tp, loc, seq, ct)
					: new Client_Card()
						.set.pos(POS.FACEUP_ATTACK);
				if (card) {
					cardsII.push(card);
					if (code && card.id !== code)
						codesII.push([card, code]);
				}
			}
			await this.update.codes(codesI.concat(codesII));
			const title = !!this.select_hint ? mainGame.get.desc(this.select_hint)
				: mainGame.get.strings.system(560);
			connect.duel.select.group.cancelable = finishable || cancelable;
			connect.duel.select.group.unselect = cardsI;
			connect.duel.select.group.select = cardsII;
			connect.duel.select.group.min = min;
			connect.duel.select.group.max = max;
			connect.duel.select.group.title = title;
			connect.duel.select.group.confirm = undefined;
			this.select_hint = undefined;
			connect.response = async (i ?: Client_Card) => {
				connect.duel.select.group.show = false;
				const msg = new Msg()
					.write.uint8(CTOS.RESPONSE)
				if (i) {
					let ct = connect.duel.select.group.unselect.indexOf(i);
					msg
						.write.uint8(1)
						.write.uint8(ct > - 1
							? ct
							: connect.duel.select.group.unselect.length
								+ connect.duel.select.group.select.indexOf(i)
						);
				} else
					msg.write.uint32(- 1);
				await send(msg);
			};
			connect.duel.select.group.show = true;
		}],
		[MSG.SELECT_CHAIN, async (msg : Msg, send : (msg : Msg) => Promise<void>) => {
			duel.clear.activate();
			msg.index ++;
			const count = msg.read.uint8() ?? 0;
			const specount = msg.read.uint8() ?? 0;
			const select_trigger = specount == 0x7f;
			msg.index += 8;
			const codes : Array<[Client_Card, number]> = [];
			let cancelable = true;
			for (let i = 0; i < count; i ++) {
				let flag = msg.read.uint8();
				const forced = msg.read.uint8();
				const code = msg.read.int32();
				const tp = this.to.player(msg.read.uint8() ?? 0);
				const loc = msg.read.uint8();
				const seq = msg.read.uint8();
				const ct = msg.read.uint8();
				const desc = msg.read.uint32();
				if (flag === undefined
					|| forced === undefined
					|| code === undefined
					|| loc === undefined
					|| seq === undefined
					|| ct === undefined
					|| desc === undefined)
					return;
				flag |= forced << 8;
				const card = loc
					? this.get.card(tp, loc, seq, ct)
					: new Client_Card()
						.set.pos(POS.FACEUP_ATTACK);
				if (card) {
					codes.push([card, code]);
					card.set.activate(COMMAND.ACTIVATE, i, desc);
					cancelable = cancelable && !forced;
				}
			}
			const resp = async (i : number = - 1) : Promise<void> => {
				codes.forEach(([card]) => card.clear.activate());
				duel.clear.activate();
				await send(new Msg()
					.write.uint8(CTOS.RESPONSE)
					.write.uint32(i)
				);
			};
			if(!select_trigger
				&& (!connect.duel.chaining || ((count == 0 || specount == 0) && connect.duel.chaining !== 3))
				&& (count == 0 || connect.duel.chaining !== 1)
			)
				await resp();
			else if (codes.length) {
				await this.update.codes(codes);
				const title = this.event + (specount === 0x7f
					? mainGame.get.strings.system(222)
						+ mainGame.get.strings.system(223)
					: mainGame.get.strings.system(203)
				);
				connect.duel.select.cards.cancelable = cancelable;
				connect.duel.select.cards.cards = codes.map(i => i[0]);
				connect.duel.select.cards.min = 1;
				connect.duel.select.cards.max = 1;
				connect.duel.select.cards.title = title;
				connect.duel.select.cards.selected.length = 0;
				this.select_hint = undefined;
				const option = (effect : Array<{ desc ?: number; index : number; }>) => {
					const array = effect
						.map(i => mainGame.get.desc(i.desc ?? - 1));
					connect.duel.select.option.cancelable = true;
					connect.duel.select.option.title = title;
					connect.duel.select.option.array = array;
					connect.duel.select.option.show = true;
					connect.duel.select.option.confirm = async (i ?: number) => {
						connect.duel.select.option.show = false;
						i !== undefined ? await connect.response?.(effect[i].index)
							: connect.duel.select.cards.show = true;
					}
				};
				connect.response = resp;
				connect.duel.select.cards.confirm = async (i ?: Client_Card) => {
					connect.duel.select.cards.show = false;
					if (i)
						i.get.activate(KEYS.ACTIVATE).length > 1
							? option(i.get.activate(KEYS.ACTIVATE))
							: await connect.response?.(i.get.activate(KEYS.ACTIVATE)[0].index);
					else
						await connect.response?.(- 1);
				};
				connect.duel.select.cards.show = true;
			} else {
				connect.duel.select.chain.confirm = async () => {
					connect.duel.select.chain.show = false;
					await resp();
				};
				connect.duel.select.chain.show = true;
			}
		}],
		[MSG.SELECT_PLACE, async (msg : Msg, send : (msg : Msg) => Promise<void>) => {
			const tp = msg.read.uint8();
			const ct = Math.max(msg.read.uint8() ?? 1, 1);
			const data = ~ (msg.read.int32() ?? 0);
			const place : number = tp === this.to.player(0) ? data : (data >>> 16) | (data << 16);
			const plaids = duel.get.plaids()
				.filter(i => i.data & place)
				.sort((x, y) => x.owner - y.owner || x.seq - y.seq);
			const title = !!this.select_hint ? mainGame.get.strings.system(569, mainGame.get.name(this.select_hint))
				: mainGame.get.strings.system(560);
			this.select_hint = undefined;
			connect.duel.select.plaid.title = title;
			connect.duel.select.plaid.plaids = plaids
			connect.duel.select.plaid.cards = plaids.map(i => this.get.card(i.owner, i.location, i.seq));
			connect.duel.select.plaid.min = ct;
			connect.duel.select.plaid.cancelable = false;
			connect.duel.select.plaid.confirm = undefined;
			connect.response = async (i ?: Plaid) => {
				connect.duel.select.plaid.show = false;
				const msg = new Msg()
					.write.uint8(CTOS.RESPONSE);
				if (i)
					msg.write.uint8(this.to.player(i.owner))
						.write.uint8(i.location)
						.write.uint8(i.seq);
				else
					msg.write.uint8(this.to.player(0))
						.write.uint8(0)
						.write.uint8(0);
				await send(msg);
			};
			connect.duel.select.plaid.show = true;
		}],
		[MSG.SELECT_POSITION, async (msg : Msg, send : (msg : Msg) => Promise<void>) => {
			msg.index ++;
			const code = msg.read.int32();
			const pos = msg.read.uint8();
			if (code === undefined || pos === undefined)
				return;

			await mainGame.load.pic([code]);
			if ([POS.FACEUP_ATTACK,
					POS.FACEUP_DEFENSE,
					POS.FACEDOWN_ATTACK,
					POS.FACEDOWN_DEFENSE
				].includes(pos))
				await send(new Msg()
					.write.uint8(CTOS.RESPONSE)
					.write.uint32(pos)
				)
			else {
				const title = mainGame.get.strings.system(561);
				connect.duel.select.pos.title = title;
				connect.duel.select.pos.id = code;
				connect.duel.select.pos.pos = pos;
				connect.duel.select.pos.confirm = undefined;
				connect.response = async (i : number) => {
					connect.duel.select.pos.show = false;
					await send(new Msg()
						.write.uint8(CTOS.RESPONSE)
						.write.uint32(i)
					);
				};
				connect.duel.select.pos.show = true;
			}
		}],
		[MSG.SELECT_TRIBUTE, async (msg : Msg, send : (msg : Msg) => Promise<void>) => {
			msg.index ++;
			const cancelable = msg.read.uint8();
			const min = msg.read.uint8();
			const max = msg.read.uint8();
			if (cancelable === undefined || min === undefined || max === undefined)
				return;
			const codes : Array<[Client_Card, number]> = [];
			const cards : Array<Client_Card> = [];
			const count = msg.read.uint8() ?? 0;
			for (let i = 0; i < count; i ++) {
				const code = msg.read.int32();
				const tp = this.to.player(msg.read.uint8() ?? 0);
				const loc = msg.read.uint8();
				const seq = msg.read.uint8();
				const ct = msg.read.uint8();
				if (code === undefined || loc === undefined || seq === undefined || ct === undefined)
					return;
				const card = loc
					? this.get.card(tp, loc, seq, ct)
					: new Client_Card()
						.set.pos(POS.FACEUP_ATTACK);
				if (card)  {
					cards.push(card);
					if (code && card.id !== code)
						codes.push([card, code]);
				}
			}
			await this.update.codes(codes);
			const title = !!this.select_hint ? mainGame.get.desc(this.select_hint)
				: mainGame.get.strings.system(531);
			connect.duel.select.cards.cancelable = !!cancelable;
			connect.duel.select.cards.cards = cards;
			connect.duel.select.cards.min = min;
			connect.duel.select.cards.max = max;
			connect.duel.select.cards.title = title;
			connect.duel.select.cards.selected.length = 0;
			connect.duel.select.cards.confirm = undefined;
			this.select_hint = undefined;
			connect.response = async (i ?: Array<Client_Card> | Client_Card) => {
				connect.duel.select.cards.show = false;
				const msg = new Msg()
					.write.uint8(CTOS.RESPONSE);
				if (Array.isArray(i)) {
					msg.write.uint8(i.length);
					i.forEach(i => msg.write.uint8(
						connect.duel.select.cards.cards
							.indexOf(i)
					));
				} else if (i instanceof Client_Card)
					msg
						.write.uint8(1)
						.write.uint8(connect.duel.select.cards.cards.indexOf(i));
				else
					msg.write.uint32(- 1);
				await send(msg);
			};
			connect.duel.select.cards.show = true;
		}],
		[MSG.SELECT_COUNTER, async (msg : Msg, send : (msg : Msg) => Promise<void>) => {
			msg.index ++;
			const counter = msg.read.uint16();
			const count = msg.read.uint16();
			if (counter === undefined || count === undefined)
				return;
			const cards : Array<Client_Card> = [];
			const counts : Array<number> = [];
			const ct = msg.read.uint8() ?? 0;
			for (let i = 0; i < ct; i ++) {
				msg.index += 4;
				const tp = this.to.player(msg.read.uint8() ?? 0);
				const loc = msg.read.uint8();
				const seq = msg.read.uint8();
				const pre_ct = msg.read.uint16();
				if (loc === undefined || seq === undefined || pre_ct === undefined)
					return;
				const card = this.get.card(tp, loc, seq);
				if (card) {
					cards.push(card);
					counts.push(pre_ct);
				}
			}
			connect.duel.select.counter.cards = cards
			connect.duel.select.counter.counter = counter;
			connect.duel.select.counter.count = count;
			connect.duel.select.counter.counts = counts;
			connect.duel.select.counter.title = mainGame.get.strings.system(204, [count, mainGame.get.strings.counter(counter)]);
			connect.duel.select.counter.confirm = undefined;
			connect.response = async (i : Array<number>) => {
				connect.duel.select.counter.show = false;
				const msg = new Msg()
					.write.uint8(CTOS.RESPONSE);
				for (const ct of i)
					msg.write.int16(ct);
				await send(msg);
			};
			connect.duel.select.counter.show = true;
			return;
		}],
		[MSG.SELECT_SUM, async (msg : Msg, send : (msg : Msg) => Promise<void>) => {
			const mode : number | undefined = msg.read.uint8();
			msg.index ++;
			const target : number | undefined = msg.read.int32();
			const min = msg.read.uint8();
			const max = msg.read.uint8();
			if (mode === undefined || target === undefined || min === undefined || max === undefined)
				return;
			const selected : Array<Client_Card> = [];
			const cards : Array<Client_Card> = [];
			const codes : Array<[Client_Card, number]> = [];
			const values : Map<Client_Card, number> = new Map();
			let ct = msg.read.uint8() ?? 0;
			for (let i = 0; i < ct; i ++) {
				const code = msg.read.int32();
				const tp = this.to.player(msg.read.uint8() ?? 0);
				const loc = msg.read.uint8();
				const seq = msg.read.uint8();
				const value : number | undefined = msg.read.uint32();
				if (code === undefined || loc === undefined || seq === undefined || value === undefined)
					return;
				const card = this.get.card(tp, loc, seq);
				if (!card) return;
				if (card) {
					values.set(card, value);
					if (code && card.id !== code)
						codes.push([card, code]);
					selected.push(card);
				}
			}
			ct = msg.read.uint8() ?? 0;
			for (let i = 0; i < ct; i ++) {
				const code = msg.read.int32();
				const tp = this.to.player(msg.read.uint8() ?? 0);
				const loc = msg.read.uint8();
				const seq = msg.read.uint8();
				const value : number | undefined = msg.read.uint32();
				if (code === undefined || loc === undefined || seq === undefined || value === undefined)
					return;
				const card = this.get.card(tp, loc, seq);
				if (!card) return;
				if (card) {
					values.set(card, value);
					if (code && card.id !== code)
						codes.push([card, code]);
					cards.push(card);
				}
			}
			await this.update.codes(codes);
			const title = !!this.select_hint ? mainGame.get.desc(this.select_hint)
				: mainGame.get.strings.system(560);
			connect.duel.select.cards.cancelable = false;
			connect.duel.select.cards.cards = selected.concat(cards);
			connect.duel.select.cards.min = (mode === 0 ? min : 0) + selected.length;
			connect.duel.select.cards.max = mode === 0 ? max + selected.length : selected.length + cards.length;
			connect.duel.select.cards.title = `${title} (${target}${mode === 0 ? '' : '+'})`;
			connect.duel.select.cards.selected = selected;
			connect.duel.select.cards.validate = (choice : Array<Client_Card>) : boolean => {
				const count : number = choice.length - selected.length;
				if ((mode === 0 && (count < min || count > max)) || selected.some((card : Client_Card) : boolean => !choice.includes(card))) return false;
				let sums : Set<number> = new Set([0]);
				let minimum : number = 0;
				let maximum : number = 0;
				let smallest : number = Infinity;
				for (const card of choice) {
					const value : number = values.get(card) ?? 0;
					const low : number = value & 0x80000000 ? value & 0x7fffffff : value & 0xffff;
					const high : number = value & 0x80000000 ? 0 : value >>> 16;
					const options : Array<number> = high ? [low, high] : [low];
					minimum += Math.min(...options);
					const largest : number = Math.max(...options);
					maximum += largest;
					smallest = Math.min(smallest, largest);
					if (mode === 0) {
						const next : Set<number> = new Set();
						for (const sum of sums)
							for (const option of options)
								if (sum + option <= target) next.add(sum + option);
						sums = next;
					}
				}
				return mode === 0 ? sums.has(target) : minimum >= target || (maximum >= target && target > maximum - smallest);
			};
			connect.duel.select.cards.confirm = undefined;
			this.select_hint = undefined;
			connect.response = async (i : Array<Client_Card> | Client_Card) => {
				connect.duel.select.cards.show = false;
				const msg = new Msg()
					.write.uint8(CTOS.RESPONSE);
				if (Array.isArray(i)) {
					msg.write.uint8(i.length);
					i.forEach(i => msg.write.uint8(
						selected.includes(i) ? 0
							: cards.indexOf(i)
					));
				} else
					msg
						.write.uint8(1)
						.write.uint8(selected.includes(i) ? 0
							: cards.indexOf(i)
						);
				await send(msg);
			};
			if (!cards.length && connect.duel.select.cards.validate(selected)) {
				await connect.response(selected);
				return;
			}
			connect.duel.select.cards.show = true;
		}],
		[MSG.SORT_CARD, async (msg : Msg, send : (msg : Msg) => Promise<void>) => {
			msg.index ++;
			const ct = msg.read.uint8() ?? 0;
			const codes : Array<[Client_Card, number]> = [];
			const cards : Array<Client_Card> = [];
			for (let i = 0; i < ct; i ++) {
				const code = msg.read.int32();
				const tp = this.to.player(msg.read.uint8() ?? 0);
				const loc = msg.read.uint8();
				const seq = msg.read.uint8();
				if (code === undefined || loc === undefined || seq === undefined)
					return;
				const card = this.get.card(tp, loc, seq);
				if (card) {
					cards.push(card)
					if (code && card.id !== code)
						codes.push([card, code]);
				}
			}
			await this.update.codes(codes);
			connect.duel.select.sort.cards = cards;
			connect.duel.select.sort.title = mainGame.get.strings.system(205);
			connect.duel.select.sort.confirm = undefined;
			connect.response = async (i : Array<number>) => {
				connect.duel.select.sort.show = false;
				const msg = new Msg()
					.write.uint8(CTOS.RESPONSE);
				for (const ct of i)
					msg.write.uint8(ct);
				await send(msg);
			};
			connect.duel.select.sort.show = true;
		}],
		[MSG.CONFIRM_DECKTOP, async (msg : Msg) => {
			const tp = this.to.player(msg.read.uint8() ?? 0);
			const ct = msg.read.uint8() ?? 0;
			const deck = duel.get.cards()
				.filter(i => (i.location & LOCATION.DECK) && i.owner === tp);
			const codes : Array<[Client_Card, number]> = [];
			for (let i = 0; i < ct; i ++) {
				const code = msg.read.int32();
				if (code === undefined)
					return;
				msg.index += 3;
				const card = deck[deck.length - 1 - i];
				codes.push([card, code]);
			}
			await this.update.codes(codes);
			await duel.confrim.decktop(codes.map(i => i[0]));
		}],
		[MSG.CONFIRM_EXTRATOP, async (msg : Msg) : Promise<void> => {
			const tp : 0 | 1 = this.to.player(msg.read.uint8() ?? 0);
			const count : number | undefined = msg.read.uint8();
			if (count === undefined) return;
			const extra : Array<Client_Card> = duel.get.cards()
				.filter((card : Client_Card) : boolean => card.owner === tp && card.location === LOCATION.EXTRA)
				.sort((a : Client_Card, b : Client_Card) : number => a.seq - b.seq);
			const facedown : Array<Client_Card> = extra.filter((card : Client_Card) : boolean => !(card.pos & POS.FACEUP));
			const codes : Array<[Client_Card, number]> = [];
			for (let i : number = 0; i < count; i ++) {
				const code : number | undefined = msg.read.int32();
				if (code === undefined || msg.index + 3 > msg.length) return;
				msg.index += 3;
				const card : Client_Card | undefined = facedown[facedown.length - 1 - i];
				if (!card) return;
				if (code) codes.push([card, code]);
			}
			await this.update.codes(codes);
			await duel.confrim.decktop(codes.map((item : [Client_Card, number]) : Client_Card => item[0]));
		}],
		[MSG.CONFIRM_CARDS, async (msg : Msg) => {
			msg.index += 2;
			const codes_self : Array<[Client_Card, number]> = [];
			const codes_oppo : Array<[Client_Card, number]> = [];
			const ct = msg.read.uint8() ?? 0;
			for (let i = 0; i < ct; i ++) {
				const code = msg.read.int32();
				const tp = this.to.player(msg.read.uint8() ?? 0);
				const loc = msg.read.uint8();
				const seq = msg.read.uint8();
				if (code === undefined || loc === undefined || seq === undefined)
					return;
				const card = this.get.card(tp, loc, seq);
				if (card)
					(tp ? codes_oppo : codes_self)
						.push([card, code]);
			}
			await this.update.codes(codes_oppo.concat(codes_self));
			if (codes_oppo.length)
				history.push(HISTORY.CONFIRM, {
					self : false,
					cards : codes_oppo.map(i => { return { id : i[1], pos : POS.FACEUP_ATTACK }; }),
					avatar : mainGame.get.avatar(0)
				});
			if (codes_self.length)
				history.push(HISTORY.CONFIRM, {
					self : true,
					cards : codes_self.map(i => { return { id : i[1], pos : POS.FACEUP_ATTACK }; }),
					avatar : mainGame.get.avatar(0)
				});
			const cards_self = codes_self.map(i => i[0]);
			const cards_oppo = codes_oppo.map(i => i[0]);
			const filter = (i : Client_Card) => (i.location & LOCATION.DECK) || (i.location & LOCATION.EXTRA);
			await duel.confrim.hand(cards_self.filter(i => !filter(i)));
			await duel.confrim.decktop(cards_self.filter(filter));
			await duel.confrim.hand(cards_oppo.filter(i => !filter(i)));
			await duel.confrim.decktop(cards_oppo.filter(filter));
		}],
		[MSG.SHUFFLE_DECK, async (msg : Msg) => {
			const tp = this.to.player(msg.read.uint8() ?? 0);
			await Promise.all([
				this.sound(KEYS.SOUND_EFFECT_SHUFFLE),
				duel.sort.deck(tp)
			]);
		}],
		[MSG.SHUFFLE_HAND, async (msg : Msg) => {
			const tp = this.to.player(msg.read.uint8() ?? 0);
			msg.index ++;
			const codes : Array<number> = [];
			const ct = duel.get.cards()
				.filter(i => i.owner === tp && (i.location & LOCATION.HAND)).length;
			for (let i = 0; i < ct; i ++) {
				const code = msg.read.int32();
				if (code === undefined) return;
				codes.push(code);
			}
			await Promise.all([
				ct > 1 ? this.sound(KEYS.SOUND_EFFECT_SHUFFLE) : Promise.resolve(),
				duel.sort.hand(tp, codes)
			]);
		}],
		[MSG.SHUFFLE_EXTRA, async (msg : Msg) => {
			const tp = this.to.player(msg.read.uint8() ?? 0);
			msg.index ++;
			const codes : Array<number> = [];
			const ct = duel.get.cards()
				.filter(i => i.owner === tp && (i.location & LOCATION.EXTRA)).length;
			for (let i = 0; i < ct; i ++) {
				const code = msg.read.int32();
				if (code === undefined) return;
				codes.push(code);
			}
			await Promise.all([
				ct > 1 ? this.sound(KEYS.SOUND_EFFECT_SHUFFLE) : Promise.resolve(),
				duel.sort.ex_deck(tp)
			]);
		}],
		[MSG.SWAP_GRAVE_DECK, async (msg : Msg) => {
			const tp = this.to.player(msg.read.uint8() ?? 0);
			const cards = duel.cards
				.filter(i => i.owner === tp)
			const grave = cards.filter(i => i.location & LOCATION.GRAVE);
			const deck = cards.filter(i => i.location & LOCATION.DECK);
			deck.forEach((i, v) => i
				.set.location(LOCATION.GRAVE)
				.set.seq(v)
			);
			let j = 0;
			let k = cards
				.filter(i => i.location & LOCATION.EXTRA).length;
			grave.forEach(i => {
				if (i.type & (TYPE.FUSION | TYPE.SYNCHRO | TYPE.XYZ | TYPE.LINK)) {
					i
						.set.location(LOCATION.EXTRA)
						.set.seq(k)
						.set.pos(POS.FACEDOWN_ATTACK);
					k ++;
				} else {
					i
						.set.location(LOCATION.DECK)
						.set.seq(j);
					j ++;
				}
			});
			await duel.update();
		}],
		[MSG.REVERSE_DECK, async () => {
			connect.duel.reverse = !connect.duel.reverse;
		}],
		[MSG.DECK_TOP, async (msg : Msg) => {
			const tp = this.to.player(msg.read.uint8() ?? 0);
			const seq = msg.read.uint8();
			const code = msg.read.int32();
			if (seq === undefined || code === undefined)
				return;
			const cards = duel.get.cards()
				.filter(i => i.owner === tp && i.location & LOCATION.DECK);
			const card = cards[cards.length - 1 - seq];
			await this.update.codes([[card, code & 0x7fffffff]]);
			await duel.update(duel.get.cards().filter(i => i.owner === tp));
		}],
		[MSG.SHUFFLE_SET_CARD, async (msg : Msg) => {
			const loc = msg.read.uint8() === LOCATION.MZONE ? LOCATION.MZONE : LOCATION.SZONE;
			const cards : Array<Client_Card> = [];
			const ct = msg.read.uint8() ?? 0;
			for (let i = 0; i < ct; i ++) {
				const tp = this.to.player(msg.read.uint8() ?? 0);
				msg.index ++;
				const seq = msg.read.uint8();
				if (seq === undefined)
					return;
				const card = this.get.card(tp, loc, seq);
				if (card) {
					cards.push(card);
					card.set.id(0);
				}
			}
			for (let i = 0; i < ct; i ++) {
				const tp = this.to.player(msg.read.uint8() ?? 0);
				msg.index ++;
				const seq = msg.read.uint8();
				msg.index ++;
				if (seq === undefined)
					return;
				const ps = cards[i].seq;
				duel.get.cards()
					.filter(i => i.owner === tp && (i.location & loc) && i.seq === ps)
					.forEach(i => i.seq = seq);
				duel.get.cards()
					.filter(i => i.owner === tp && (i.location & loc) && i.seq === seq)
					.forEach(i => i.seq = ps);
			}
			await Promise.all([
				ct > 1 ? this.sound(KEYS.SOUND_EFFECT_SHUFFLE) : Promise.resolve(),
				duel.update()
			]);
		}],
		[MSG.NEW_TURN, async (msg : Msg) => {
			const tp = this.to.player((msg.read.uint8() ?? 0) & 0x1);
			connect.duel.turn = tp;
			await this.sound(KEYS.SOUND_EFFECT_NEXTTURN);
			connect.duel.turns[tp] ++;
			history.push(HISTORY.TURN, {
				self : !tp,
				cards : [],
				avatar : mainGame.get.avatar(0),
				number : connect.duel.turns[tp]
			});
		}],
		[MSG.NEW_PHASE, async (msg : Msg) => {
			const p = msg.read.uint16();
			if (p === undefined)
				return;
			await Promise.all([
				this.sound(KEYS.SOUND_EFFECT_PHASE),
				phase.on(connect.duel.turn, p),
				duel.btn?.phase(p) ?? Promise.resolve()
			]);
			history.push(HISTORY.PHASE, {
				self : !connect.duel.turn,
				cards : [],
				avatar : mainGame.get.avatar(connect.duel.turn),
				number : p
			});
		}],
		[MSG.MOVE, async (msg : Msg) => {
			const code = msg.read.int32();
			const from = {
				tp : this.to.player(msg.read.uint8() ?? 0),
				loc : msg.read.uint8(),
				seq : msg.read.uint8(),
				ct : msg.read.uint8()
			};
			const to = {
				tp : this.to.player(msg.read.uint8() ?? 0),
				loc : msg.read.uint8(),
				seq : msg.read.uint8(),
				pos : msg.read.uint8()
			};
			const reason = msg.read.int32();
			if (code === undefined || reason === undefined
				|| Object.values(from).includes(undefined)
				|| Object.values(to).includes(undefined)
			)
				return;

			let card : Client_Card | undefined = undefined;
			if (!from.loc) {
				await mainGame.load.pic([code]);
				card = duel.add
					.card(to.tp, to.loc!, to.seq!, to.pos, code)
					.set
					.id(code);
			}
			else if (!to.loc) {
				card = this.get.card(from.tp, from.loc!, from.seq!, from.ct!);
				if (card) {
					if (code && card.id !== code) {
						await mainGame.load.pic([code]);
						card.set.id(code);
					}
					duel.remove.card(card);
				}
			} else if ((to.loc & LOCATION.OVERLAY) && (from.loc & LOCATION.OVERLAY)) {
				const ocard = [
					this.get.card(from.tp, from.loc & 0x7f, from.seq!),
					this.get.card(to.tp, to.loc & 0x7f, to.seq!)
				];
				if (ocard[0] && ocard[1]) {
					card = ocard[0].overlays[from.ct!];
					if (card) {
						const ct = ocard[0].overlays.indexOf(card);
						ocard[0].overlays.splice(ct, 1);
						ocard[1].overlays.push(card);
						if (ocard[1].location & LOCATION.ONFIELD)
							card
								.set.owner(to.tp)
								.set.location(ocard[1].location | LOCATION.OVERLAY)
								.set.seq(ocard[1].seq)
								.set.pos(POS.FACEUP_ATTACK);
					}
				}
			} else if (to.loc & LOCATION.OVERLAY) {
				card = this.get.card(from.tp, from.loc, from.seq!);
				const ocard = this.get.card(to.tp, to.loc & 0x7f, to.seq!);
				if (ocard && card) {
					if (code && card.id !== code) {
						await mainGame.load.pic([code]);
						card.set.id(code);
					}
					card.clear.equip();
					ocard.overlays.push(card);
					ocard.overlays.push(...card.overlays);
					card.overlays.length = 0;
					if (ocard.location & LOCATION.ONFIELD)
						card
							.set.owner(to.tp)
							.set.location(ocard.location | LOCATION.OVERLAY)
							.set.seq(ocard.seq)
							.set.pos(POS.FACEUP_ATTACK);
				}
			} else if (from.loc & LOCATION.OVERLAY) {
				const ocard = this.get.card(from.tp, from.loc & 0x7f, from.seq!);
				card = ocard?.overlays[from.ct!];
				if (ocard && card) {
					const ct = ocard.overlays.indexOf(card);
					ocard.overlays.splice(ct, 1);
					card
						.set.owner(to.tp)
						.set.location(to.loc!)
						.set.seq(to.seq!)
						.set.pos(to.pos!);
				}
			} else {
				card = this.get.card(from.tp, from.loc, from.seq!);
				if (card) {
					if ((code || to.loc !== LOCATION.EXTRA) && card.id !== code) {
						await mainGame.load.pic([code]);
						card.set.id(code);
					}
					card.set.hint_msg('');
					if (from.loc !== to.loc) {
						card.clear.equip();
						if (from.loc & LOCATION.ONFIELD)
							card.clear.counter();
					}
					card
						.set.owner(to.tp)
						.set.location(to.loc!)
						.set.seq(to.seq!)
						.set.pos(to.pos!);
					
					if (to.loc & LOCATION.ONFIELD)
						for (const i of card.overlays)
							i
								.set.owner(to.tp)
								.set.location(card.location | LOCATION.OVERLAY)
								.set.seq(card.seq)
								.set.pos(POS.FACEUP_ATTACK);
				}
			}
			if (card) {
				if (to.loc === LOCATION.HAND)
					card.set.public(!!(to.pos! & POS.FACEUP));
				history.push(HISTORY.MOVE, {
					self : !from.tp,
					cards : [{
						id : card.id,
						pos : card.id ? POS.FACEUP_ATTACK : POS.FACEDOWN_ATTACK
					}],
					from : mainGame.get.location(from.loc!),
					to : mainGame.get.location(to.loc!)
				});
			}
			await Promise.all([
				to.loc === from.loc && (reason & REASON.DESTROY)
					? this.sound(KEYS.SOUND_EFFECT_DESTROYED)
					: Promise.resolve(),
				duel.update()
			]);
		}],
		[MSG.POS_CHANGE, async (msg : Msg) => {
			const code = msg.read.int32();
			const tp = this.to.player(msg.read.uint8() ?? 0);
			const loc = msg.read.uint8();
			const seq = msg.read.uint8();
			const per_pos = msg.read.uint8();
			const pos = msg.read.uint8();
			if (code === undefined
				|| loc === undefined
				|| seq === undefined
				|| per_pos === undefined
				|| pos === undefined
			)
				return;
			const card = this.get.card(tp, loc, seq);
			if (card) {
				if ((per_pos & POS.FACEUP) && (pos & POS.FACEDOWN))
					card.clear.counter();
				if (code && card.id !== code)
					await this.update.codes([[card, code]]);
				card.set.pos(pos);
				this.event = mainGame.get.strings.system(1600);
				await card.update();
			}
		}],
		[MSG.SET, async () => {
			await this.sound(KEYS.SOUND_EFFECT_SET);
			this.event = mainGame.get.strings.system(1601);
		}],
		[MSG.SWAP, async (msg : Msg) => {
			msg.index += 4;
			const card_I = {
				tp : this.to.player(msg.read.uint8() ?? 0),
				loc : msg.read.uint8(),
				seq : msg.read.uint8()
			};
			msg.index += 5;
			const card_II = {
				tp : this.to.player(msg.read.uint8() ?? 0),
				loc : msg.read.uint8(),
				seq : msg.read.uint8()
			};
			if (card_I.loc === undefined
				|| card_I.seq === undefined
				|| card_II.loc === undefined
				|| card_II.seq === undefined)
				return;
			const cards = [
				duel.get.cards().filter(i =>
					i.owner === card_I.tp
					&& (i.location & card_I.loc!)
					&& i.seq === card_I.seq
				),
				duel.get.cards().filter(i =>
					i.owner === card_II.tp
					&& (i.location & card_II.loc!)
					&& i.seq === card_II.seq
				),
			];
			cards[0]
				.forEach(i => i
					.set.owner(card_II.tp!)
					.set.location(card_II.loc!)
					.set.seq(card_II.seq!)
				);
			cards[1]
				.forEach(i => i
					.set.owner(card_I.tp!)
					.set.location(card_I.loc!)
					.set.seq(card_I.seq!)
				);
			this.event = mainGame.get.strings.system(1602);
		}],
		[MSG.FIELD_DISABLED, async (msg : Msg) => {
			const data = msg.read.int32();
			if (data === undefined) return;
			const place : number = connect.duel.is_first ? data : (data >>> 16) | (data << 16);
			await Promise.all(duel.get.plaids()
				.map((plaid : Plaid) : Promise<void> => plaid.set.forbbiden(!!(plaid.data & place)))
			);
		}],
		[MSG.SUMMONING, async (msg : Msg) => {
			const code = msg.read.int32();
			this.event = mainGame.get.strings.system(1603, mainGame.get.name(code));
			if (connect.replaying)
				return;
			await Promise.all([
				this.sound(KEYS.SOUND_EFFECT_SUMMON),
				mainGame.load.pic([code ?? 0]),
				duel.summon_ani.play(code ?? 0)
			]);
		}],
		[MSG.SUMMONED, async () => {
			this.event = mainGame.get.strings.system(1604);
		}],
		[MSG.SPSUMMONING, async (msg : Msg) => {
			const code = msg.read.int32();
			this.event = mainGame.get.strings.system(1605, mainGame.get.name(code));
			if (connect.replaying)
				return;
			await Promise.all([
				this.sound(KEYS.SOUND_EFFECT_SPECIALSUMMON),
				mainGame.load.pic([code ?? 0]),
				duel.summon_ani.play(code ?? 0)
			]);
		}],
		[MSG.SPSUMMONED, async () => {
			this.event = mainGame.get.strings.system(1606);
		}],
		[MSG.FLIPSUMMONING, async (msg : Msg) => {
			const code = msg.read.int32();
			this.event = mainGame.get.strings.system(1607, mainGame.get.name(code));
			if (connect.replaying)
				return;
			await Promise.all([
				this.sound(KEYS.SOUND_EFFECT_FLIP),
				mainGame.load.pic([code ?? 0]),
				duel.summon_ani.play(code ?? 0)
			]);
		}],
		[MSG.FLIPSUMMONED, async () => {
			this.event = mainGame.get.strings.system(1608);
		}],
		[MSG.CHAINING, async (msg : Msg) => {
			const code = msg.read.int32();
			const tp = this.to.player(msg.read.uint8() ?? 0);
			const loc = msg.read.uint8();
			const seq = msg.read.uint8();
			const ct = msg.read.uint8();
			if (code === undefined
				|| loc === undefined
				|| seq === undefined
				|| ct === undefined
			)
				return;
			const card = this.get.card(tp, loc, seq, ct);
			if (card) {
				await mainGame.load.pic([code]);
				card
					.set.id(code)
					.set.chain(connect.duel.chain.length + 1);
				const reveal_hand = card.location === LOCATION.HAND;
				if (reveal_hand)
					card.hand_reveal_count ++;
				try {
					await card.update();
					this.chain_code = code;
					connect.duel.chain.push(card);
					history.push(HISTORY.CHAINING, {
						self : !tp,
						cards : [{
							id : card.id,
							pos : POS.FACEUP_ATTACK
						}],
						number : connect.duel.chain.length
					});
					await Promise.all([
						this.sound(KEYS.SOUND_EFFECT_ACTIVATE),
						card.hint.activate(),
						connect.duel.hint(code)
					]);
				} finally {
					if (reveal_hand) {
						card.hand_reveal_count --;
						if (card.location === LOCATION.HAND)
							await card.update();
					}
				}
			}
		}],
		[MSG.CHAINED, async () => {
			this.event = mainGame.get.strings.system(1609, mainGame.get.name(this.chain_code));
		}],
		[MSG.CHAIN_SOLVED, async () => {
			const card = connect.duel.chain.pop();
			if (card) {
				card.set.chain(connect.duel.chain.indexOf(card) + 1);
				await card.update();
			}
			if (!connect.duel.chain.length)
				this.chain_code = 0;
		}],
		[MSG.CHAIN_END, async () => {
			connect.duel.chain.forEach(i => i.set.chain(0));
			const cards = connect.duel.chain.slice();
			connect.duel.chain.length = 0;
			await duel.update(cards);
			this.chain_code = 0;
		}],
		[MSG.CHAIN_NEGATED, async (msg : Msg) => {
			const ct = msg.read.uint8();
			if (!ct) return;
			await Promise.all([
				this.sound(KEYS.SOUND_EFFECT_EXPLODE),
				connect.duel.chain[ct - 1]?.hint.negative()
			]);
		}],
		[MSG.RANDOM_SELECTED, async (msg : Msg) => {
			msg.index ++;
			const count = msg.read.uint8() ?? 0;
			for (let i = 0; i < count; i ++) {
				const tp = this.to.player(msg.read.uint8() ?? 0);
				const loc = msg.read.uint8();
				const seq = msg.read.uint8();
				const ct = msg.read.uint8();
				if (loc === undefined
					|| seq === undefined
					|| ct === undefined)
					return;
				const card = this.get.card(tp, loc, seq, ct);
				if (card)
					await card.hint.selected();
			}
		}],
		[MSG.BECOME_TARGET, async (msg : Msg) => {
			const ct = msg.read.uint8() ?? 0;
			for (let i = 0; i < ct; i ++) {
				const tp = this.to.player(msg.read.uint8() ?? 0);
				const loc = msg.read.uint8();
				const seq = msg.read.uint8();
				msg.index ++;
				if (loc === undefined
					|| seq === undefined)
					return;
				const card = this.get.card(tp, loc, seq);
				if (card)
					await card.hint.selected();
			}
		}],
		[MSG.DRAW, async (msg : Msg) => {
			const tp = this.to.player(msg.read.uint8() ?? 0);
			const ct = msg.read.uint8();
			if (ct === undefined)
				return;
			this.event = mainGame.get.strings.system(1611 + tp, ct);
			const codes : Array<number> = [];
			for (let i = 0; i < ct; i ++)
				codes.push((msg.read.uint32() ?? 0) & 0x7fffffff);
			await mainGame.load.pic(codes);
			history.push(HISTORY.DRAW, {
				self : !tp,
				cards : codes.map(i => {return { id : i, pos : POS.FACEUP_ATTACK }; }),
				avatar : mainGame.get.avatar(tp)
			});
			
			await Promise.all([
				this.sound(KEYS.SOUND_EFFECT_DRAW),
				duel.update(duel.draw(tp, ct, codes))
			]);
		}],
		[MSG.DAMAGE, async (msg : Msg) => {
			const tp = this.to.player(msg.read.uint8() ?? 0);
			const val = msg.read.int32();
			if (val === undefined) return;
			await Promise.all([
				this.sound(KEYS.SOUND_EFFECT_DAMAGE),
				connect.duel.player[tp].lose_lp(val)
			]);
			this.event = mainGame.get.strings.system(1613 + tp, val);
		}],
		[MSG.RECOVER, async (msg : Msg) => {
			const tp = this.to.player(msg.read.uint8() ?? 0);
			const val = msg.read.int32();
			if (val === undefined) return;
			await Promise.all([
				this.sound(KEYS.SOUND_EFFECT_GAINLP),
				connect.duel.player[tp].recover_lp(val)
			]);
			this.event = mainGame.get.strings.system(1615 + tp, val);
		}],
		[MSG.EQUIP, async (msg : Msg) => {
			const card_I = {
				tp : this.to.player(msg.read.uint8() ?? 0),
				loc : msg.read.uint8(),
				seq : msg.read.uint8()
			};
			msg.index ++;
			const card_II = {
				tp : this.to.player(msg.read.uint8() ?? 0),
				loc : msg.read.uint8(),
				seq : msg.read.uint8()
			};
			if (card_I.loc === undefined
				|| card_I.seq === undefined
				|| card_II.loc === undefined
				|| card_II.seq === undefined
			)
				return;
			const cards = [
				this.get.card(card_I.tp, card_I.loc, card_I.seq),
				this.get.card(card_II.tp, card_II.loc, card_II.seq),
			];
			if (cards[0] === undefined || cards[1] === undefined)
				return;
			cards[1]
				.set.equip(cards[0]);
			await this.sound(KEYS.SOUND_EFFECT_EQUIP);
		}],
		[MSG.LPUPDATE, async (msg : Msg) => {
			const tp = this.to.player(msg.read.uint8() ?? 0);
			const val = msg.read.int32();
			if (val === undefined) return;
			connect.duel.player[tp].change_lp(val);
		}],
		[MSG.UNEQUIP, async (msg : Msg) => {
			const tp = this.to.player(msg.read.uint8() ?? 0);
			const loc = msg.read.uint8();
			const seq = msg.read.uint8();
			if (loc === undefined || seq === undefined)
				return;
			const card = this.get.card(tp, loc, seq);
			card?.clear.equip();
		}],
		[MSG.ADD_COUNTER, async (msg : Msg) => {
			const type = msg.read.uint16();
			const tp = this.to.player(msg.read.uint8() ?? 0);
			const loc = msg.read.uint8();
			const seq = msg.read.uint8();
			const ct = msg.read.uint16();
			if (type === undefined
				|| loc === undefined
				|| seq === undefined
				|| ct === undefined
			)
				return;
			const card = this.get.card(tp, loc, seq);
			if (card) {
				card.set.counter(type, ct, true);
				await Promise.all([
					this.sound(KEYS.SOUND_EFFECT_ADDCOUNTER),
					card.update()
				]);
			}
		}],
		[MSG.REMOVE_COUNTER, async (msg : Msg) => {
			const type = msg.read.uint16();
			const tp = this.to.player(msg.read.uint8() ?? 0);
			const loc = msg.read.uint8();
			const seq = msg.read.uint8();
			const ct = msg.read.uint16();
			if (type === undefined
				|| loc === undefined
				|| seq === undefined
				|| ct === undefined
			)
				return;
			const card = this.get.card(tp, loc, seq);
			if (card) {
				card.set.counter(type, - ct, true);
				await Promise.all([
					this.sound(KEYS.SOUND_EFFECT_REMOVECOUNTER),
					card.update()
				]);
			}
		}],
		[MSG.ATTACK, async (msg : Msg) => {
			const card_I = {
				tp : this.to.player(msg.read.uint8() ?? 0),
				loc : msg.read.uint8(),
				seq : msg.read.uint8()
			};
			msg.index ++;
			const card_II = {
				tp : this.to.player(msg.read.uint8() ?? 0),
				loc : msg.read.uint8(),
				seq : msg.read.uint8()
			};
			if (card_I.loc === undefined
				|| card_I.seq === undefined
				|| card_II.loc === undefined
				|| card_II.seq === undefined
			)
				return;
			const cards = [
				this.get.card(card_I.tp, card_I.loc, card_I.seq),
				this.get.card(card_II.tp, card_II.loc, card_II.seq),
			];
			if (cards[0] === undefined)
				return;
			this.attack_code = cards[0].id;
			if (cards[1]) {
				this.event = mainGame.get.strings.system(
					1619,
					[mainGame.get.name(this.attack_code), mainGame.get.name(cards[1].id)]
				);
				history.push(HISTORY.BATTLE, {
					self : Boolean(card_I.tp),
					cards : [
						{ id : cards[0].id, pos : cards[0].pos },
						{ id : cards[1].id, pos : cards[1].pos },
					]
				});
			} else {
				this.event = mainGame.get.strings.system(1620, mainGame.get.name(this.attack_code));
				history.push(HISTORY.BATTLE, {
					self : Boolean(card_I.tp),
					cards : [
						{ id : cards[0].id, pos : cards[0].pos }
					]
				});
			}
			await Promise.all([
				this.sound(KEYS.SOUND_EFFECT_ATTACK),
				duel.attack(...(cards as [Client_Card, Client_Card | undefined]))
			]);
		}],
		[MSG.BATTLE, async (msg : Msg) : Promise<void> => {
			const cards : Array<Client_Card> = [];
			for (let i : number = 0; i < 2; i ++) {
				const tp : 0 | 1 = this.to.player(msg.read.uint8() ?? 0);
				const loc : number | undefined = msg.read.uint8();
				const seq : number | undefined = msg.read.uint8();
				if (msg.read.uint8() === undefined) return;
				const attack : number | undefined = msg.read.int32();
				const defense : number | undefined = msg.read.int32();
				const destroyed : number | undefined = msg.read.uint8();
				if (loc === undefined || seq === undefined || attack === undefined || defense === undefined || destroyed === undefined) return;
				const card : Client_Card | undefined = this.get.card(tp, loc, seq);
				if (card) {
					card.set.atk(attack).set.def(defense);
					cards.push(card);
				}
			}
			if (cards.length) await duel.update(cards);
		}],
		[MSG.ATTACK_DISABLED, async () => {
			this.event = mainGame.get.strings.system(1621, mainGame.get.name(this.attack_code));
		}],
		[MSG.MISSED_EFFECT, async (msg : Msg) => {
			msg.index += 4;
			// const code = msg.read.int32();
			//todo
		}],
		[MSG.TOSS_COIN, async (msg : Msg) => {
			let str = mainGame.get.strings.system(1623);
			const result : Array<string> = [];
			const tp = this.to.player(msg.read.uint8() ?? 0);
			const ct = msg.read.uint8() ?? 0;
			for (let i = 0; i < ct; i ++) {
				const pos = msg.read.uint8();
				const value = mainGame.get.strings.system(pos ? 60 : 61);
				result.push(value);
				str += ` [${value}] `;
				if (connect.replaying)
					continue;
				await Promise.all([
					rollCoin({
						result : pos ? 'front' : 'back',
						duration : 1050,
						stay : 550,
						size : 80
					}),
					this.sound(KEYS.SOUND_EFFECT_COINFLIP)
				]);
			}
			this.hint(str);
			history.push(HISTORY.COIN, {
				self : !!tp,
				avatar : mainGame.get.avatar(connect.duel.turn),
				cards : [],
				number : result.join(' ')
			});
		}],
		[MSG.TOSS_DICE, async (msg : Msg) => {
			let str = mainGame.get.strings.system(1624);
			const result : Array<number> = [];
			const tp = this.to.player(msg.read.uint8() ?? 0);
			const ct = msg.read.uint8() ?? 0;
			for (let i = 0; i < ct; i ++) {
				const dot = msg.read.uint8() ?? 0;
				result.push(dot);
				str += ` [${dot}] `;
				if (connect.replaying)
					continue;
				await Promise.all([
					rollDice({
						sides : 6,
						result : dot,
						duration : 800,
						stay : 800,
						size : 80,
						diceColor : 'white',
						dotColor : 'black'
					}),
					this.sound(KEYS.SOUND_EFFECT_DICEROLL)
				]);
			}
			this.hint(str);
			history.push(HISTORY.DICE, {
				self : !!tp,
				avatar : mainGame.get.avatar(connect.duel.turn),
				cards : [],
				number : result.join(' ')
			});
		}],
		[MSG.ROCK_PAPER_SCISSORS, async () => {
			if (connect.replaying)
				return;
			connect.duel.rps.head = CTOS.RESPONSE;
			connect.duel.rps.show = true;
		}],
		[MSG.HAND_RES, async (msg : Msg) => {
			const data = msg.read.uint8();
			if (data === undefined)
				return;
			let key : number;
			const res = [
				(data & 0x3) - 1,
				((data >> 2) & 0x3) - 1
			];
			if (!connect.duel.is_first)
				res.reverse();
			if (res[0] === res[1])
				key = I18N_KEYS.SERVER_RPS_BYE;
			else {
				key = res[0] === res[1] + 1 || res[0] === res[1] - 2
					? I18N_KEYS.SERVER_RPS_WIN
					: I18N_KEYS.SERVER_RPS_LOSE;

				connect.duel.rps.show = false;
			}
			this.hint(mainGame.get.text(key));
		}],
		[MSG.ANNOUNCE_RACE, async (msg : Msg, send : (msg : Msg) => Promise<void>) => {
			msg.index ++;
			const ct = msg.read.uint8();
			const available = msg.read.int32();
			if (ct === undefined || available === undefined)
				return;
			connect.duel.select.race.available = available;
			connect.duel.select.race.count = ct;
			connect.duel.select.race.confirm = undefined;
			connect.duel.select.race.title = !!this.select_hint
				? mainGame.get.desc(this.select_hint)
				: mainGame.get.strings.system(563);
			this.select_hint = undefined;
			connect.response = async (i : number) => {
				connect.duel.select.race.show = false;
				await send(new Msg()
					.write.uint8(CTOS.RESPONSE)
					.write.uint32(i)
				);
			};
			connect.duel.select.race.show = true;
		}],
		[MSG.ANNOUNCE_ATTRIB, async (msg : Msg, send : (msg : Msg) => Promise<void>) => {
			msg.index ++;
			const ct = msg.read.uint8();
			const available = msg.read.int32();
			if (ct === undefined || available === undefined)
				return;
			connect.duel.select.attribute.available = available;
			connect.duel.select.attribute.count = ct;
			connect.duel.select.attribute.confirm = undefined;
			connect.duel.select.attribute.title = !!this.select_hint
				? mainGame.get.desc(this.select_hint)
				: mainGame.get.strings.system(563);
			this.select_hint = undefined;
			connect.response = async (i : number) => {
				connect.duel.select.attribute.show = false;
				await send(new Msg()
					.write.uint8(CTOS.RESPONSE)
					.write.uint32(i)
				);
			};
			connect.duel.select.attribute.show = true;
		}],
		[MSG.ANNOUNCE_CARD, async (msg : Msg, send : (msg : Msg) => Promise<void>) => {
			msg.index ++;
			const codes : Array<number> = [];
			const ct = msg.read.uint8() ?? 0;
			for (let i = 0; i < ct; i ++) {
				const code = msg.read.uint32();
				if (code === undefined)
					return;
				codes.push(code);
			}
			const check_setcode = (setcode : number, value : number) => {
				const settype = value & 0x0fff;
				const setsubtype = value & 0xf000;
				return setcode && (setcode & 0x0fff) == settype && (setcode & setsubtype) == setsubtype;
			};
			connect.duel.select.code.codes = mainGame.get.codes((i) => {
				if (i.alias || (i.type & TYPE.TOKEN))
					return false;

				const stack : Array<number> = [];

				for (const code of codes) {
					switch (code) {
						case OPCODE.ADD:
							if (stack.length >= 2)
								stack.push(stack.pop()! + stack.pop()!);
							break;
						case OPCODE.SUB:
							if (stack.length >= 2)
								stack.push(- stack.pop()! + stack.pop()!);
							break;
						case OPCODE.MUL:
							if (stack.length >= 2)
								stack.push(stack.pop()! * stack.pop()!);
							break;
						case OPCODE.DIV:
							if (stack.length >= 2) {
								const rhs = stack.pop()!;
								const lhs = stack.pop()!;
								stack.push(rhs ? Math.trunc(lhs / rhs) : 0);
							}
							break;
						case OPCODE.AND:
							if (stack.length >= 2) {
								stack.push(Number(!!(stack.pop()! && stack.pop()!)));
							}
							break;
						case OPCODE.OR:
							if (stack.length >= 2)
								stack.push(Number(!!(stack.pop()! || stack.pop()!)));
							break;
						case OPCODE.NEG:
							if (stack.length >= 1)
								stack.push(- stack.pop()!);
							break;
						case OPCODE.NOT:
							if (stack.length >= 1)
								stack.push(Number(!stack.pop()));
							break;
						case OPCODE.ISCODE:
							if (stack.length >= 1)
								stack.push(Number(i.id === stack.pop()));
							break;
						case OPCODE.ISSETCARD:
							if (stack.length >= 1) {
								const setcode = stack.pop()!;
								let res = false;

								for (const x of i.setcode)
									if (check_setcode(x, setcode)) {
										res = true;
										break;
									}

								stack.push(Number(res));
							}
							break;
						case OPCODE.ISTYPE:
							if (stack.length >= 1)
								stack.push(Number(!!(i.type & stack.pop()!)));
							break;
						case OPCODE.ISRACE:
							if (stack.length >= 1)
								stack.push(Number(!!(i.race & stack.pop()!)));
							break;
						case OPCODE.ISATTRIBUTE:
							if (stack.length >= 1)
								stack.push(Number(!!(i.attribute & stack.pop()!)));
							break;
						default:
							stack.push(code);
							break;
					}
				}
				return stack.length === 1 && !!stack[0];
			});
			await mainGame.load.pic(connect.duel.select.code.codes.slice(0, 100));
			connect.duel.select.code.confirm = undefined;
			connect.duel.select.code.title = !!this.select_hint
				? mainGame.get.desc(this.select_hint)
				: mainGame.get.strings.system(564);
			this.select_hint = undefined;
			connect.response = async (i : number) => {
				connect.duel.select.code.show = false;
				await send(new Msg()
					.write.uint8(CTOS.RESPONSE)
					.write.uint32(i)
				);
			};
			connect.duel.select.code.show = true;
		}],
		[MSG.ANNOUNCE_NUMBER, async (msg : Msg, send : (msg : Msg) => Promise<void>) => {
			msg.index ++;
			const array : Array<number> = [];
			const ct = msg.read.uint8() ?? 0;
			for (let i = 0; i < ct; i ++) {
				const num = msg.read.uint32();
				if (num === undefined)
					return;
				array.push(num);
			}
			connect.duel.select.number.array = array;
			connect.duel.select.number.confirm = undefined;
			connect.duel.select.number.title = !!this.select_hint
				? mainGame.get.desc(this.select_hint)
				: mainGame.get.strings.system(565);
			this.select_hint = undefined;
			connect.response = async (i : number) => {
				connect.duel.select.number.show = false;
				await send(new Msg()
					.write.uint8(CTOS.RESPONSE)
					.write.uint32(i)
				);
			};
			connect.duel.select.number.show = true;
		}],
		[MSG.CARD_HINT, async (msg : Msg) => {
			const tp = this.to.player(msg.read.uint8() ?? 0);
			const loc = msg.read.uint8();
			const seq = msg.read.uint8();
			msg.index ++;
			const type = msg.read.uint8();
			const key = msg.read.int32();
			if (loc === undefined
				|| seq === undefined
				|| type === undefined
				|| key === undefined
			)
				return;
			const card = this.get.card(tp, loc, seq);
			if (card) {
				if (type === DESC.ADD) {
					const v = card.desc.get(key) ?? 0;
					card.set.desc(key, v + 1);
				} else if (type === DESC.REMOVE) {
					const v = (card.desc.get(key) ?? 1) - 1;
					card.set.desc(key, v);
				} else
					card.set.hint_msg((() : string => {
						switch (type) {
							case DESC.TURN:
								return mainGame.get.strings.system(211) + key;
							case DESC.CARD:
								return mainGame.get.strings.system(212) + mainGame.get.name(key);
							case DESC.RACE:
								return mainGame.get.strings.system(213) + mainGame.get.strings.race(key);
							case DESC.ATTRIBUTE:
								return mainGame.get.strings.system(214) + mainGame.get.strings.attribute(key);
							case DESC.NUMBER:
								return mainGame.get.strings.system(215) + key;
							default:
								return '';
						}
					})());
			}
		}],
		[MSG.PLAYER_HINT, async (msg : Msg) => {
			const tp = this.to.player(msg.read.uint8() ?? 0);
			const type = msg.read.uint8();
			const key = msg.read.int32();
			if (key === undefined)
				return;
			if (type === DESC.ADD) {
				const v = connect.duel.player[tp].desc.get(key) ?? 0;
				connect.duel.player[tp].desc.set(key, v + 1);
			} else if (type === DESC.REMOVE) {
				const v = (connect.duel.player[tp].desc.get(key) ?? 1) - 1;
				v >= 1 ? connect.duel.player[tp].desc.set(key, v)
					: connect.duel.player[tp].desc.delete(key);
			}
		}],
		[MSG.MATCH_KILL, async (msg : Msg) => {
			this.match_kill = msg.read.int32() ?? 0;
		}],
		[MSG.TAG_SWAP, async (msg : Msg) => {
			const tp = this.to.player(msg.read.uint8() ?? 0);
			const deck = msg.read.uint8();
			const ex = msg.read.uint8();
			const ex_p = msg.read.uint8();
			const hand = msg.read.uint8();
			const code = msg.read.int32();
			if (deck === undefined
				|| ex === undefined
				|| ex_p === undefined
				|| hand === undefined
				|| code === undefined
			)
				return;
			const cards = duel.get.cards()
				.filter(i => i.owner === tp
					&& (i.location & (LOCATION.HAND | LOCATION.EXTRA | LOCATION.DECK))
				);
			cards
				.forEach(i => duel.remove.card(i));
			const ct = [0, 1].includes(connect.duel.player[tp].index)
				? connect.duel.player[tp].index ? 0 : 1
				: connect.duel.player[tp].index === 2 ? 3 : 2;
			connect.duel.player[tp].index = ct;
			connect.duel.player[tp].name = connect.wait.players[ct].name;
			const codes : Array<[Client_Card, number]> = [];
			for (let i = 0; i < deck; i ++) {
				const c = duel.add.card(tp, LOCATION.DECK, i);
				if (i === deck - 1)
					codes.push([c, code]);
			}
			for (let i = 0; i < hand; i ++) {
				const code = msg.read.int32();
				if (code === undefined)
					return;
				const c = duel.add.card(tp, LOCATION.DECK, deck + i);
				codes.push([c, code]);
			}
			for (let i = 0; i < ex; i ++) {
				const code = msg.read.int32();
				if (code === undefined)
					return;
				const c = duel.add.card(tp, LOCATION.EXTRA, i,
					i >= (ex - ex_p) ? POS.FACEUP_ATTACK : POS.FACEDOWN_ATTACK
				);
				codes.push([c, code & 0x7fffffff]);
			}
			await this.update.codes(codes);
			const h = duel.draw(tp, hand);
			await duel.update();
			history.push(HISTORY.DRAW, {
				self : !tp,
				cards : h.map(i => {return { id : i.id, pos : POS.FACEUP_ATTACK }; }),
				avatar : mainGame.get.avatar(tp)
			});
		}],
		[MSG.RELOAD_FIELD, async (msg : Msg) => {
			msg.index ++;
			for (let i = 0; i < 2; i ++) {
				const tp = this.to.player(i);
				const lp = msg.read.int32();
				if (lp === undefined)
					return;
				connect.duel.player[tp].change_lp(lp);
				for (let seq = 0; seq < 7; seq ++) {
					const bool = msg.read.uint8();
					if (bool) {
						const pos = msg.read.uint8();
						const overlay = msg.read.uint8() ?? 0;
						const ocard = duel.add.card(tp, LOCATION.MZONE, seq, pos);
						for (let ov = 0; ov < overlay; ov ++) {
							const xcard = duel
								.add
								.card(
									tp,
									LOCATION.MZONE | LOCATION.OVERLAY,
									seq,
									POS.FACEUP_ATTACK
								)
								.set
								.overlay(ov);
							ocard.overlays.push(xcard);
						}
					}
				}
				for (let seq = 0; seq < 8; seq ++) {
					const bool = msg.read.uint8();
					if (bool) {
						const pos = msg.read.uint8();
						duel.add.card(tp, LOCATION.SZONE, seq, pos);
					}
				}
				[LOCATION.DECK, LOCATION.HAND, LOCATION.GRAVE, LOCATION.REMOVED]
					.forEach(loc => {
						const ct = msg.read.uint8() ?? 0;
						for (let seq = 0; seq < ct; seq ++)
							duel.add.card(tp, loc, seq);
					});
				const ex = msg.read.uint8() ?? 0;
				const ex_p = msg.read.uint8() ?? 0;
				for (let seq = 0; seq < ex; seq ++)
					duel.add.card(tp, LOCATION.EXTRA, seq,
					seq >= (ex - ex_p) ? POS.FACEUP_ATTACK : POS.FACEDOWN_ATTACK
				);
			}
			const codes : Array<[Client_Card, number]> = [];
			const ct = msg.read.uint8() ?? 0;
			for (let i = 0; i < ct; i ++) {
				const code = msg.read.int32();
				const tp = this.to.player(msg.read.uint8() ?? 0);
				const loc = msg.read.uint8();
				const seq = msg.read.uint8();
				const ct = msg.read.uint8();
				if (code === undefined
					|| loc === undefined
					|| seq === undefined
					|| ct === undefined
				)
					return;
				msg.index += 7;
				const card = this.get.card(tp, loc, seq, ct);
				if (card)
					codes.push([card.set.chain(i + 1), code]);
			}
			await this.update.codes(codes);
			await duel.update();
			if (codes.length) {
				this.chain_code = codes[codes.length - 1][1];
				const cards = codes.map(i => i[0]);
				cards.forEach((i, v) => {
					history.push(HISTORY.CHAINING, {
						self : !i.owner,
						cards : [{
							id : i.id,
							pos : POS.FACEUP_ATTACK
						}],
						number : v + 1
					});
					connect.duel.chain.push(i);
				});
				this.event = mainGame.get.strings.system(1609, mainGame.get.name(this.chain_code));
			}
		}],
	]);
};

export default Protocol;