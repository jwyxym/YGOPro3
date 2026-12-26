import { markRaw } from 'vue';
import { YGOProYrp3d } from 'ygopro-yrp3d-encode';
import PQueue from 'p-queue';

import Msg from './msg';
import { MSG, STOC, HINT } from './network';
import mainGame from '@/script/game';
import { I18N_KEYS } from '@/script/language/i18n';
import connect from '@/pages/duel/connect';

const MERGE_MSG : Set<number> = new Set([
	MSG.UPDATE_DATA,
	MSG.UPDATE_CARD,
	MSG.WAITING,
	...Object.entries(MSG)
		.filter(([key] : [string, number]) : boolean => key.startsWith('SELECT_'))
		.map(([, value] : [string, number]) : number => value)
]);

const MERGE_HINT : Set<number> = new Set([
	HINT.EVENT,
	HINT.SELECTMSG,
	HINT.EFFECT,
	HINT.ZONE
]);

class Replay3D {
	yrp3d = new YGOProYrp3d();
	queue = new PQueue({ 
		concurrency: 1,
		autoStart: true
	}).on('active', () => {
		this.step ++;
		if (this.step === this.target) {
			this.queue.pause();
			this.target = -1;
		}
	});
	list : Array<() => Promise<void>> = [];
	snapshots : Array<any> = [];
	kind : 'replay' = 'replay';
	step : number = 0;
	target : number = -1;
	on_disconnect ?: () => Promise<void>;
	on = async (bytes : Uint8Array, call_back : {
		on_connect ?: (name : [string, string], duel_rule : number) => Promise<void>
		on_message ?: (messgae : Msg, send : (msg : Msg) => Promise<void>) => Promise<void>
		on_disconnect ?: () => Promise<void>
	}) => {
		const replay = this.yrp3d.fromYrp3d(bytes);
		this.on_disconnect = call_back.on_disconnect;
		await call_back.on_connect?.([replay.name0, replay.name1], replay.masterRule);
		const groups : Array<Array<Msg>> = [];
		for (const packet of replay.messages) {
			const m : Msg = new Msg([STOC.GAME_MSG]).concat(packet.toPayload());
			const last : Array<Msg> | undefined = groups[groups.length - 1];

			if (last && (
					MERGE_MSG.has(m.content[1])
					|| (
						m.content[1] === MSG.HINT
						&& MERGE_HINT.has(m.content[2])
					)
				))
					last.push(m);
				else
					groups.push([m]);
		}
		
		for (const group of groups) {
			const step = async () => {
				for (const m of group)
					await call_back.on_message?.(m.clone(), Promise.resolve);
			};
			this.list.push(step);
			this.queue.add(step);
		}
		
		const end = async () : Promise<void> => {
			await mainGame.sleep(200);
			connect.duel.win.await = new Promise<string | void>(
				(r) => connect.duel.win.resolve = r
			);
			connect.duel.win.title = mainGame.get.text(I18N_KEYS.DUEL_REPLAY_END);
			connect.duel.win.message = '';
			connect.duel.win.show = true;
			await connect.duel.win.await;
			connect.duel.win.resolve = undefined;
			await this.on_disconnect?.();
		};
		this.list.push(end);
		this.queue.add(end);
	};
	disconnect = async () : Promise<void> => {
		this.queue.clear();
		this.queue.start();
		this.step = 0;
		this.target = -1;
		this.list.length = 0;
		this.snapshots.length = 0;
		await this.on_disconnect?.();
	};
	seek = async (target : number) : Promise<void> => {
		if (target < 1)
			return;
		this.queue.pause();
		await this.queue.onPendingZero();
		this.queue.clear();
		this.step = 0;
		for (let i : number = 0; i < target; i ++) {
			await this.list[i]();
			this.step ++;
		}
		for (let i : number = target; i < this.list.length; i ++)
			this.queue.add(this.list[i]);
	};
};

const replay3d = markRaw(new Replay3D());
export default replay3d;
export { Replay3D };