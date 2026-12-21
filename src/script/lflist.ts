import { KEYS } from './constant';
import mainGame from './game';
import type Card from './card';

type LFListData = {
	name : string;
	hash : number;
	lflist : Array<[number, number]>;
	credit_limits : Array<[string, number]>;
	credits : Array<[number, Array<[string, number]>]>;
};

const palette : string[] = ['#ffcf54', '#b49aff', '#79ed96', '#ff965e', '#85baff', '#e7f46b'];

class LFList {
	creditColors : Map<string, string> = new Map();
	name : string;
	hash : number;
	lflist : Map<number, number>;
	credit_limits : Map<string, number>;
	credits : Map<number, Map<string, number>>;

	constructor (obj : LFListData) {
		this.name = obj.name;
		this.hash = obj.hash;
		this.lflist = new Map(obj.lflist);
		// Rust HashMap 的迭代顺序不固定，按名称分配颜色。
		this.credit_limits = new Map(obj.credit_limits);
		if (this.credit_limits.has('genesys'))
			this.creditColors.set('genesys', 'aqua');
		let index : number = 0;
		for (const key of Array.from(this.credit_limits.keys()).sort()) {
			if (key === 'genesys')
				continue;
			this.creditColors.set(key, palette[index] ?? `hsl(${(index * 137.508) % 360}, 90%, 72%)`);
			index++;
		}
		this.credits = new Map();
		for (const [code, values] of obj.credits)
			this.credits.set(code, new Map(values));
	}

	get = {
		branch : (key : string) : string | undefined =>
			this.credit_limits.has(key) ? key : this.creditColors.keys().next().value,
		code : (code : number | string) : number => {
			let card : Card = mainGame.get.card(code);
			while (card.alias) {
				const alias : Card = mainGame.get.card(card.alias);
				if (alias === mainGame.unknown)
					break;
				card = alias;
			}
			return card.id;
		},
		lflist : (code : number | string) : number =>
			this.lflist.get(this.get.code(code)) ?? mainGame.get.system(KEYS.SETTING_CT_CARD) as number,
		credit : (code : number | string, key : string) : number =>
			this.credits.get(this.get.code(code))?.get(key) ?? 0
	};
}
export default LFList;
export type { LFListData };