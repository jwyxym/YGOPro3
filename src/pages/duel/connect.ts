import { reactive } from 'vue';

import mainGame from '@/script/game';
import { KEYS } from '@/script/constant';
import Card from '@/script/card';
import { I18N_KEYS } from '@/script/language/i18n';
import invoke from '@/script/invoke';
import voice from '@/script/voice';
import { copy } from '@/script/tauri';

import Deck from '@/pages/deck/deck';
import { toast } from '@/pages/toast/toast';

import { type Replay3D } from './ygo-protocol/yrp3d';
import Socket from './ygo-protocol/socket';
import Msg from './ygo-protocol/msg';
import { CTOS, VERSION } from './ygo-protocol/network';

import * as Selecter from './selecter/selecter';

import type Client_Card from './scene/client_card';

import { history } from './log/history/history';
import { chat, ChatMsg } from './log/chat';

class Wait {
	players = [
		{ name : '', status : false, avatar : '' },
		{ name : '', status : false, avatar : '' },
		{ name : '', status : false, avatar : '' },
		{ name : '', status : false, avatar : '' }
	];
	self = {
		is_host : false,
		position : 0,
	};
	info = {
		room_name : '',
		lflist : 0,
		rule : 0,
		mode : 0,
		duel_rule : - 1,
		no_check_deck : false,
		no_shuffle_deck : false,
		start_lp : 0,
		start_hand : 0,
		draw_count : 0,
		time_limit : 0,
		watch : 0
	};
	kick = async (v : number) : Promise<void> => await connect.send?.(
		new Msg()
			.write.uint8(CTOS.HS_KICK)
			.write.uint8(v)
	);
	deck = {
		current : undefined as undefined | Deck,
		send : async (deck ?: Deck) : Promise<void> => {
			const player = this.players[this.self.position];
			if (!player) return;
			if (deck) {
				this.deck.current = deck;
				if (player.status)
					await connect.send?.(new Msg()
						.write.uint8(CTOS.HS_NOTREADY));
				const msg = new Msg()
					.write.uint8(CTOS.UPDATE_DECK)
					.write.uint32(deck.main.length + deck.extra.length)
					.write.uint32(deck.side.length);
				for (const i of deck.main
					.concat(deck.extra)
					.concat(deck.side)
				)
					msg.write.uint32(i);
				await connect.send?.(msg);
				await connect.send?.(new Msg()
					.write.uint8(CTOS.HS_READY));
			} else
				await connect.send?.(new Msg()
					.write.uint8(CTOS.HS_NOTREADY));
		},
		chk : async (
			result ?: (value : string | true | PromiseLike<string | true>) => void
		) : Promise<string | true> => this.deck.result = result as any,
		promise : undefined as Promise<string | true> | undefined,
		result : undefined as ((value : string | true | PromiseLike<string | true>) => void) | undefined
	}
	duelist = async () => await connect.send?.(
		new Msg()
			.write.uint8(CTOS.HS_TODUELIST)
	);
	watcher = async () => await connect.send?.(
		new Msg()
			.write.uint8(CTOS.HS_TOOBSERVER)
	);
	start = async () => await connect.send?.(
		new Msg()
			.write.uint8(CTOS.HS_START)
	);
};

class Player {
	index : number;
	name : string;
	time : number;
	lp : number;
	lp_effect : { value : number; id : number };
	time_on : boolean;
	desc : Map<number, number>;
	constructor () {
		this.index = - 1;
		this.name = '';
		this.time = 0;
		this.lp = 0;
		this.lp_effect = { value : 0, id : 0 };
		this.time_on = false;
		this.desc = new Map();
	};
	async change_lp (lp : number) : Promise<void> {
		const difference : number = lp - this.lp;
		if (!connect.replaying && difference) {
			this.lp_effect.value = difference;
			this.lp_effect.id ++;
		}
		this.lp = lp;
		if (connect.replaying)
			return;
		await mainGame.sleep(600);
	};
	async lose_lp (lp : number) : Promise<void> {
		if (!connect.replaying && lp) {
			this.lp_effect.value = - lp;
			this.lp_effect.id ++;
		}
		this.lp -= lp;
		if (connect.replaying)
			return;
		await mainGame.sleep(600);
	};
	async recover_lp (lp : number) : Promise<void> {
		if (!connect.replaying && lp) {
			this.lp_effect.value = lp;
			this.lp_effect.id ++;
		}
		this.lp += lp;
		if (connect.replaying)
			return;
		await mainGame.sleep(600);
	};
};

class Duel {
	is_first = false;
	card : undefined | Client_Card | Card | string | number = undefined;
	card_info_version = 0;
	cards : Array<Client_Card> = [];
	player : [Player, Player] = reactive([new Player(), new Player()]);
	chain : Array<Client_Card> = [];
	about : number =  0;
	hint_pic = '';
	hint = async (code : number) : Promise<void> => {
		if (connect.replaying)
			return;
		await mainGame.load.pic([code]);
		connect.duel.hint_pic = mainGame.get.card(code).pic;
		await mainGame.sleep(400);
		connect.duel.hint_pic = '';
		await mainGame.sleep(100);
	};
	chaining : 0 | 1 | 2 | 3 = 1;
	turn : 0 | 1 = 0;
	turns : [number, number] = [0, 0];
	shuffle = false;
	reverse = false;
	win = {
		show : false,
		title : '',
		message : '',
		resolve : undefined as ((name ?: string) => string | void) | undefined,
		await : undefined as Promise<string | void> | undefined
	};
	select = {
		cards : new Selecter.Cards(),
		group : new Selecter.Group(),
		confirm : new Selecter.Confirm(),
		code : new Selecter.Codes(),
		plaid : new Selecter.Plaids(),
		number : new Selecter.Number(),
		option : new Selecter.Option(),
		race : new Selecter.Race(),
		attribute : new Selecter.Attribute(),
		pos : new Selecter.Pos(),
		counter : new Selecter.Counter(),
		sort : new Selecter.Sort(),
		chain : new Selecter.Chain(),
		chk : () : boolean => [
			connect.duel.select.cards.show,
			connect.duel.select.group.show,
			connect.duel.select.confirm.show,
			connect.duel.select.code.show,
			connect.duel.select.plaid.show,
			connect.duel.select.number.show,
			connect.duel.select.option.show,
			connect.duel.select.race.show,
			connect.duel.select.attribute.show,
			connect.duel.select.pos.show,
			connect.duel.select.counter.show,
			connect.duel.select.sort.show,
			connect.duel.select.chain.show,
			connect.duel.rps.show
		].includes(true)
	};
	rps = {
		show : false,
		head : CTOS.HAND_RESULT,
		send : async (v : number) : Promise<void> => {
			if (connect.duel.rps.head === CTOS.RESPONSE)
				connect.duel.player[0].time_on = false;
			await connect.send?.(
				new Msg()
					.write.uint8(connect.duel.rps.head)
					.write.uint8(v)
			);
		}
	};
	ai ?: () => Promise<void>;
	constructor () {
		this.win.await = new Promise<string | void>((r) => this.win.resolve = r);
	};
};
const connect = reactive({
	debouncing : false,
	replaying : false,
	resetReplay : () : void => {
		const duel : Duel = new Duel();
		duel.player[0].name = connect.duel.player[0].name;
		duel.player[1].name = connect.duel.player[1].name;
		duel.chaining = connect.duel.chaining;
		connect.duel = duel;
		history.queue.clear();
		history.clear();
		chat.queue.clear();
		chat.clear();
	},
	state : 0 as 0 | 1 | 2 | 3 | 4,
	wait : new Wait(),
	duel : new Duel(),
	protocol : undefined as undefined | Socket | Replay3D,
	timeout : {
		timer : undefined as ReturnType<typeof setTimeout> | undefined,
		generation : 0,
		stop : () : void => {
			clearTimeout(connect.timeout.timer);
			connect.timeout.timer = undefined;
			connect.timeout.generation ++;
		},
		start : (delay : number = 5000) : void => {
			connect.timeout.stop();
			const generation : number = connect.timeout.generation;
			connect.timeout.timer = setTimeout(() => {
				if (generation !== connect.timeout.generation) return;
				connect.timeout.stop();
				invoke.log.write('udp connect timeout');
				connect.close();
			}, delay);
		}
	},
	chat : {
		show : false,
		on : () : void => connect.chat.show ? connect.chat.off()
			: (() => {
				connect.chat.show = true;
				toast.clear();
			})(),
		off : () : void => connect.chat.show = false as any,
	},
	send : undefined as undefined | ((msg : Msg) => Promise<void>),
	response : undefined as undefined | ((...args : any[]) => Promise<void>),
	on : async (i ?: {
		name : string;
		pass : string;
		address : string;
		protocal : 0 | 1 | 2 | 3 | 4;
	} | {
		name : string;
		args : [any, string];
		deck : string;
		p2p : boolean;
	} | {
		replay : string
	} | Deck) => {
		if (connect.debouncing || connect.timeout.timer !== undefined)
			return;
		connect.debouncing = true;
		try {
			switch (connect.state) {
				case 0:
					connect.timeout.stop();
					const protocol = new (await import('./ygo-protocol/protocol')).default();
					if (i && 'replay' in i) {
						connect.protocol = (await import('./ygo-protocol/yrp3d')).default;
						const bytes = await invoke.replay.read(i.replay);
						await connect.protocol.on(bytes, {
							on_connect : async (name : [string, string], duel_rule : number) : Promise<void> => {
								connect.duel.player[0].name = name[0];
								connect.duel.player[1].name = name[1];
								connect.wait.info.duel_rule = duel_rule;
								connect.state = 2;
							},
							on_message : protocol.read,
							on_disconnect : async () : Promise<void> => {
								connect.clear();
								voice.play.bgm(KEYS.BACK_BGM);
							}
						});
					} else {
						const local_server = i && 'args' in i;
						const callback = (name : string, pass : string, address : string, port : number) => {
							return {
								on_connect : async (send : (msg : Msg) => Promise<void>) : Promise<void> => {
									connect.send = send;
									if (connect.protocol?.kind !== 'udp')
										connect.state = 1;
									await send(new Msg()
										.write.uint8(CTOS.EXTERNAL_ADDRESS)
										.write.uint32(0)
										.write.str(address));
									await send(new Msg()
										.write.uint8(CTOS.PLAYER_INFO)
										.write.str(name, 40));
									await send(new Msg()
										.write.uint8(CTOS.JOIN_GAME)
										.write.uint16(VERSION)
										.write.uint16(0)
										.write.uint32(0)
										.write.str(pass, 40));
									if (local_server && port) {
										connect.duel.ai = async () => await invoke.bot.start(`${i.args[1]} Port=${port}`, i.deck);
										if (i.args[1])
											await connect.duel.ai();
									} else
										connect.duel.ai = async () => await connect.send?.(new Msg()
											.write.uint8(CTOS.CHAT)
											.write.str('/ai'));
								},
								on_message : protocol.read,
								on_disconnect : async () : Promise<void> => {
									connect.clear();
									connect.state = 0;
									voice.play.bgm(KEYS.BACK_BGM);
									if (local_server) {
										await Promise.all([
											invoke.server.stop(),
											invoke.bot.stop(),
											i.p2p ? invoke.p2p.stop() : Promise.resolve()
										]);
									} else if (i && 'protocal' in i && i.protocal === 4)
										await invoke.p2p.stop();
								}
							};
						};
						if (local_server) {
							const port = await invoke.server.start(i.args[0]);
							if (port) {
								const address = `localhost:${port}`;
								const p = callback(i.name, '', address, port);
								connect.protocol = (await import('./ygo-protocol/tcp')).default;
								await Promise.all([
									connect.protocol.connect(address, p),
									mainGame.set.system(KEYS.SETTING_SERVER_PLAYER_NAME, i.name),
									(async () => {
										if (!i.p2p)
											return;
										const address = await invoke.p2p.host(port);
										if (address) {
											const SERVER = mainGame.get.text(I18N_KEYS.SERVER);
											chat.push(new ChatMsg(SERVER, address, mainGame.get.avatar(2)))
											await copy(address);
											toast.info(mainGame.get.text(I18N_KEYS.SINGLE_P2P_SUCCESS));
										} else
											toast.error(mainGame.get.text(I18N_KEYS.SINGLE_P2P_ERROR));
									})()
								]);
							}
						} else {
							const para = i as {
								name : string;
								pass : string;
								address : string;
								protocal : 0 | 1 | 2 | 3 | 4;
							};
							if (!para.name)
								throw mainGame.get.text(I18N_KEYS.SERVER_NAME_ERROR);
							else if (!para.address)
								throw mainGame.get.text(I18N_KEYS.SERVER_ADDRESS_ERROR);
							const pass = para.pass.startsWith('#') && para.pass.startsWith('##') ? para.pass.slice(1) : para.pass;
							const p = callback(para.name, pass, para.address, 0);
							const get_srv = async () : Promise<string> => {
								const address : string | undefined = para.protocal === 4
									? await invoke.p2p.join(para.address) : para.address;
								if (!address)
									throw mainGame.get.text(I18N_KEYS.SERVER_P2P_ERROR);
								if (!address.includes(':') && !para.protocal)
									return await invoke.game.get_srv(address);
								return address;
							};
							if (__WEB__)
								switch (para.protocal) {
									case 3:
										para.address = `wss://${para.address}`;
										connect.protocol = (await import('./ygo-protocol/ws')).default;
										break;
									default:
										para.address = `ws://${para.address}`;
										connect.protocol = (await import('./ygo-protocol/ws')).default;
										break;
								}
							else
								switch (para.protocal) {
									case 0:
										connect.protocol = (await import('./ygo-protocol/tcp')).default;
										break;
									case 1:
										para.address = `udp://${para.address}`;
										connect.protocol = (await import('./ygo-protocol/udp')).default;
										break;
									case 2:
										para.address = `ws://${para.address}`;
										connect.protocol = (await import('./ygo-protocol/ws')).default;
										break;
									case 3:
										para.address = `wss://${para.address}`;
										connect.protocol = (await import('./ygo-protocol/ws')).default;
										break;
									case 4:
										para.address = `p2p://${para.address}`;
										connect.protocol = (await import('./ygo-protocol/tcp')).default;
										break;
								}
							const promise = await Promise.all([
								mainGame.set.system(KEYS.SETTING_SERVER_PLAYER_NAME, para.name, false),
								mainGame.set.system(KEYS.SETTING_SERVER_PASS, para.pass, false),
								get_srv()
							]);
							const check = connect.protocol.kind === 'udp';
							if (check)
								connect.timeout.start();
							const [, connected] = await Promise.all([
								mainGame.set.system(KEYS.SETTING_SERVER_ADDRESS, para.address),
								connect.protocol.connect(promise[2], p)
							]);
							if (!connected && check) {
								connect.timeout.stop();
								await connect.protocol.disconnect();
								connect.clear();
							}
						}
					}
					break;
				case 1:
					connect.wait.players.filter(i => i.status).length < (connect.wait.info.mode & 0x2 ? 4 : 2)
						? toast.info(mainGame.get.text(I18N_KEYS.SERVER_PLAYER_ERROR))
						: await connect.wait.start();
					break;
				case 2:
					history.clear();
					connect.duel.player[0] = new Player();
					connect.duel.player[1] = new Player();
					connect.duel.chain.length = 0;
					
					connect.duel.select.cards.show = false;
					Object.values(connect.duel.select).forEach(i => {
						if ('show' in i)
							i.show = false;
					});
					break;
				case 3:
					const deck = i as Deck;  
					const msg = new Msg()
						.write.uint8(CTOS.UPDATE_DECK)
						.write.uint32(deck.main.length + deck.extra.length)
						.write.uint32(deck.side.length);
					for (const i of deck.main
						.concat(deck.extra)
						.concat(deck.side)
					)
						msg.write.uint32(i);
					await connect.send?.(msg);
					break;
			}
		} catch (e) {
			if (connect.timeout.timer !== undefined) connect.close();
			await invoke.log.write(e);
			connect.clear();
		} finally {
			connect.debouncing = false;
		}
	},
	close : () => {
		connect.timeout.stop();
		try {
			connect.protocol
				? connect.protocol.disconnect()
				: connect.clear();
		} catch {}
	},
	clear : () => {
		connect.timeout.stop();
		connect.chat.off();
		history.clear();
		chat.clear();
		connect.state = 0;
		connect.wait = new Wait();
		connect.duel = new Duel();
		connect.response = undefined;
		connect.send = undefined;
		connect.protocol = undefined;
	}
});

export default connect;
export { Player };