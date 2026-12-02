import { toRaw } from 'vue';
import type Client_Card from '@/pages/duel/scene/client_card';
import type Plaid from '@/pages/duel/scene/plaid';
import connect from '@/pages/duel/connect';
import { Replay3D } from '@/pages/duel/ygo-protocol/yrp3d';

class Base {
	private _show : boolean = false;
	get show (): boolean {
		return this._show;
	};
	set show (show : boolean) {
		if (toRaw(connect.protocol!) instanceof Replay3D)
			return;
		this._show = show;
	};
	confirm ?: ((...args : any[]) => Promise<void>);
}
class Cards extends Base {
	cards : Array<Client_Card> = [];
	cancelable = false;
	min = 0;
	max = 0;
	title = '';
	selected : Array<Client_Card> = [];
	validate ?: (cards : Array<Client_Card>) => boolean;
};
class Group extends Base {
	select : Array<Client_Card> = [];
	unselect : Array<Client_Card> = [];
	cancelable = false;
	min = 0;
	max = 0;
	title = '';
};
class Confirm extends Base {
	message = '';
	chk = true;
	title = '';
};
class Codes extends Base {
	codes : Array<number> = [];
	title = '';
};
class Plaids extends Base {
	plaids : Array<Plaid> = [];
	cards : Array<Client_Card | undefined> = [];
	cancelable = false;
	min = 0;
	title = '';
};
class Number extends Base {
	array : Array<number> = [];
	title = '';
};
class Option extends Base {
	array : Array<string> = [];
	cancelable = false;
	title = '';
};
class Race extends Base {
	available = 0;
	count = 0;
	title = '';
};
class Attribute extends Base {
	available = 0;
	count = 0;
	title = '';
};
class Pos extends Base {
	pos = 0;
	id  = 0;
	title = '';
};
class Counter extends Base {
	cards : Array<Client_Card> = [];
	counter = 0;
	title = '';
	count = 0;
	counts : Array<number> = [];
};
class Sort extends Base {
	cards : Array<Client_Card> = [];
	title = '';
}
const Chain = Base;
export { Cards, Group, Confirm, Codes, Plaids, Number, Option, Race, Attribute, Pos, Counter, Sort, Chain };