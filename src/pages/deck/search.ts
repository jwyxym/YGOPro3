import type LFList from '@/script/lflist';
import Card, { TYPE } from '@/script/card';
import mainGame from '@/script/game';
import { KEYS } from '@/script/constant';
import calculator from './calculator';

interface AndOr {
	type : boolean;
	category : boolean;
	link : boolean;
};

class Search {
	cards ?: Array<Card>;
	ot ?: Array<number>;
	type ?: [Array<number>, Array<number>, Array<number>, Array<number>];
	attribute ?: Array<number>;
	race ?: Array<number>;
	category ?: Array<number>;
	link ?: Array<number>;
	lflist ?: string;
	forbidden ?: Array<string>;
	score : string[] = [];
	branch : string = '';
	lv ?: Array<string>;
	atk ?: Array<string>;
	def ?: Array<string>;
	scale ?: Array<string>;
	desc ?: Array<string>;
	setcode ?: Array<number>;
	id ?: number;
	// ture为and，false为or
	and_or : AndOr = {
		type : false,
		category : false,
		link : false
	};

	set = {
		cards : (cards : Array<Card>) => { this.cards = cards; return this; },
		ot : (ot : Array<number>) => { this.ot = ot; return this; },
		type : (type : [Array<number>, Array<number>, Array<number>, Array<number>]) => { this.type = type; return this; },
		attribute : (attribute : Array<number>) => { this.attribute = attribute; return this; },
		category : (category : Array<number>) => { this.category = category; return this; },
		race : (race : Array<number>) => { this.race = race; return this; },
		link : (link : Array<number>) => { this.link = link; return this; },
		lflist : (lflist : string) => { this.lflist = lflist; return this; },
		forbidden : (value : string) : Search => {
			this.forbidden = value.split(mainGame.get.system(KEYS.SETTING_SEARCH_SPLIT) as string).filter(Boolean);
			return this;
		},
		score : (value : string, branch : string) : Search => {
			this.score = value.split(mainGame.get.system(KEYS.SETTING_SEARCH_SPLIT) as string).filter(Boolean);
			this.branch = branch;
			return this;
		},
		lv : (lv : string) => { this.lv = lv.split(mainGame.get.system(KEYS.SETTING_SEARCH_SPLIT) as string).filter(i => i); return this; },
		atk : (atk : string) => { this.atk = atk.split(mainGame.get.system(KEYS.SETTING_SEARCH_SPLIT) as string).filter(i => i); return this; },
		def : (def : string) => { this.def = def.split(mainGame.get.system(KEYS.SETTING_SEARCH_SPLIT) as string).filter(i => i); return this; },
		scale : (scale : string) => { this.scale = scale.split(mainGame.get.system(KEYS.SETTING_SEARCH_SPLIT) as string).filter(i => i); return this; },
		desc : (desc : string) => { if (desc) this.desc = Array.from(new Set(desc.split(mainGame.get.system(KEYS.SETTING_SEARCH_SPLIT) as string).filter(i => i))); return this; },
		setcode : (setcode : Array<number>) => { this.setcode = setcode.map(i => i & 0xfff).filter(i => i); return this; },
		id : (id : number) => { this.id = id; return this; },
		and_or : (and_or : AndOr) => { this.and_or = and_or; return this; }
	};

	search = () : Array<Card> => {
		if (!this.cards) return [];
		const and_or = (and_or : boolean, ct : number, length : number) => and_or ? ct !== length : ct === 0;
		const compare = (i : string, num : number, except ?: number) => i.includes('..') ? calculator.interval(i, num, except) : calculator.compare(i, num);
		const list : LFList | undefined = this.lflist ? mainGame.lflist.get(this.lflist) : undefined;
		const branch : string | undefined = list?.get.branch(this.branch);
		return this.cards.filter(card =>
			!((this.desc && this.desc.length && this.desc.filter(i => card.name.includes(i) || card.desc.includes(i) || card.id.toString() === i || compare(i, card.id)).length !== this.desc.length)
				|| (this.ot && this.ot.length && this.ot.findIndex(i => i.toString(2).split('1').length > 2 ? card.ot.toString(2).split('1').length > 2 : i === card.ot) === -1)
				|| (this.attribute && this.attribute.length && !this.attribute.includes(card.attribute))
				|| (this.race && this.race.length && !this.race.includes(card.race))
				|| (this.link && this.link.length && (!card.is_link() || and_or(this.and_or.link, this.link.filter(i => card.link & i).length, this.link.length)))
				|| (this.category && this.category.length && and_or(this.and_or.category, this.category.filter(i => card.category & i).length, this.category.length))
				|| (this.lv && this.lv.length && this.lv.findIndex(i => compare(i, card.level)) === -1)
				|| (this.scale && this.scale.length && this.scale.findIndex(i => compare(i, card.scale)) === -1)
				|| (this.atk && this.atk.length && this.atk.findIndex(i => compare(i.replace('?', '-1'), card.atk)) === -1)
				|| (this.def && this.def.length && this.def.findIndex(i => compare(i.replace('?', '-1'), card.def)) === -1)
				|| (this.type && this.type.length === 4 && ((this.type[0] && this.type[0].length && this.type[0].findIndex(i => card.type & i) === -1)
					|| (this.type[1] && this.type[1].length && (card.is_monster() || (this.type[1].includes(TYPE.NORMAL) ? this.type[1].findIndex(i => i === TYPE.NORMAL ? card.type === TYPE.SPELL || card.type === TYPE.TRAP : card.type & i) === -1
						: this.type[1].findIndex(i => card.type & i) === -1)))
					|| (this.type[2] && this.type[2].length && (!card.is_monster() || and_or(this.and_or.type, this.type[2].filter(i => card.type & i).length, this.type[2].length)))
					|| (this.type[3] && this.type[3].length && this.type[3].findIndex(i => card.type & i) > -1))
				)
			)
			&& (!list || !this.forbidden?.length || this.forbidden.some((term : string) : boolean =>
				compare(term, list.get.lflist(card.id))))
			&& (!list || !branch || !this.score.length || this.score.some((term : string) : boolean =>
				compare(term, list.get.credit(card.id, branch))))
		);
	};

	about = () : Array<Card> => {
		if (!this.cards) return [];
		return this.cards.filter(card => (
				(this.desc && this.desc.length && this.desc.some(i => card.name.includes(i) || card.desc.includes(i)))
				|| (this.setcode && this.setcode.some(j => card.setcode.some(i => (i & 0xfff) === j)))
				|| (card.alias === this.id)
			)
			&& card.id !== this.id
		);
	};
};

export default Search;