import mainGame from '@/script/game';
import LFList from '@/script/lflist';
import { KEYS } from '@/script/constant';
import Card from '@/script/card';
import Deck from './deck';
import './card.scss';

const new_card = (
	id : number | string,
	width : number,
	height : number,
	callback ?: (i : HTMLDivElement) => void,
	lazy = false
) : HTMLDivElement => {
	const card = document.createElement('div');
	card.draggable = true;
	card.classList.add('ygopro3__deck__card', 'font-atk');
	card.style.width = width + 'px';
	card.style.height = height + 'px';
	const pic = mainGame.get.card(id).pic;
	if (lazy)
		lazy_card(card, pic);
	else
		card.style.backgroundImage = `url('${pic}')`;
	card.dataset.id = typeof id === 'string' ? id : id.toString();

	const badges : HTMLDivElement = document.createElement('div');
	badges.className = 'deck-badges';
	card.appendChild(badges);
	callback?.(card);
	return card;
};

const new_list = (
	card : Card,
	callback ?: (i : HTMLDivElement) => void
) : HTMLDivElement => {
	const item = document.createElement('div');
	const c = new_card(card.id, 90 / 1.45, 90, callback, true);
	item.classList.add('ygopro3__deck__list');
	item.dataset.id = c.id.toString();
	const body = document.createElement('div');
	const name = document.createElement('b');
	name.innerText = card.name;
	const id = document.createElement('span');
	id.innerText = card.id.toString();
	body.appendChild(name);
	body.appendChild(id);
	item.appendChild(c);
	item.appendChild(body);
	return item;
};

let observer : IntersectionObserver | undefined;

const lazy_card = (card : HTMLDivElement, pic : string) => {
	if (!('IntersectionObserver' in window)) {
		card.style.backgroundImage = `url('${pic}')`;
		return;
	}
	card.dataset.pic = pic;
	observer ??= new IntersectionObserver((entries) => {
		for (const entry of entries) {
			if (!entry.isIntersecting)
				continue;
			const el = entry.target as HTMLDivElement;
			if (el.dataset.pic) {
				el.style.backgroundImage = `url('${el.dataset.pic}')`;
				delete el.dataset.pic;
			}
			observer?.unobserve(el);
		}
	}, { rootMargin : '200px' });
	observer.observe(card);
};

const append = (
	els : Array<HTMLDivElement>,
	deck : Deck,
	width : number,
	height : number,
	callback : (i : HTMLDivElement) => void
) : [Array<HTMLDivElement>, Array<HTMLDivElement>, Array<HTMLDivElement>] => {
	const result = [[], [], []] as [Array<HTMLDivElement>, Array<HTMLDivElement>, Array<HTMLDivElement>];
	for (const [index, value] of ['main', 'extra', 'side'].entries()) {
		const el = els[index];
		for (const id of deck[value as keyof Deck] as Array<number>) {
			const card = add(id, width, height, el!, callback);
			result[index].push(card);
		}
	}
	return result;
};

const add = (
	id : number | string,
	width : number,
	height : number,
	el : HTMLElement,
	callback : (i : HTMLDivElement) => void
) : HTMLDivElement => {
	const card = new_card(id, width, height, callback);
	el.appendChild(card);
	return card;
};

const remove = (
	target : EventTarget | null
) : HTMLDivElement | undefined => {
	if (!(target instanceof HTMLElement))
		return undefined;
	const card = target.closest('.ygopro3__deck__card') as HTMLDivElement | null;
	card?.remove();
	return card ?? undefined;
};

const count = (els : HTMLDivElement[], lflist ?: LFList) : void => {
	for (const el of els) {
		const badges : HTMLElement = el.children[0] as HTMLElement;
		badges.replaceChildren();
		el.removeAttribute('title');
		if (!lflist)
			continue;

		const code : number = lflist.get.code(el.dataset.id!);
		const limit : number | undefined = lflist.lflist.get(code);
		const values : Map<string, number> | undefined = lflist.credits.get(code);
		const labels : string[] = [];
		let hidden : number = 0;
		const addBadge = (text : string, color : string) : void => {
			const badge : HTMLElement = document.createElement('b');
			badge.textContent = text;
			badge.style.color = color;
			if (text.length > 2)
				badge.style.fontSize = Math.max(8, 38 / text.length) + 'cqw';
			badges.appendChild(badge);
		};
		if (limit !== undefined && limit !== mainGame.get.system(KEYS.SETTING_CT_CARD))
			addBadge(String(limit), 'hotpink');
		if (!values)
			continue;

		for (const [key, color] of lflist.creditColors) {
			const value : number | undefined = values.get(key);
			if (!value)
				continue;
			labels.push(`${key}: ${value}`);
			if (badges.childElementCount < 6)
				addBadge(String(value), color);
			else
				hidden++;
		}
		if (labels.length)
			el.title = labels.join('\n');
		if (hidden > 0) {
			badges.lastElementChild?.remove();
			addBadge('+' + (hidden + 1), 'white');
		}
	}
};
const append_list = (
	target : HTMLElement,
	cards : Array<Card>,
	callback ?: (i : HTMLDivElement) => void
) => {
	for (const c of cards) {
		const item = new_list(c, callback);
		target.appendChild(item);
	}
};

const clear_list = (target : HTMLElement) => {
	for (const item of Array.from(target.children)) {
		const card = item.children[0];
		if (card instanceof HTMLDivElement)
			observer?.unobserve(card);
	}
	target.replaceChildren();
};

const count_list = (
	target : HTMLElement,
	lflist ?: LFList) => {
	const els = Array.from(target.children) as Array<HTMLDivElement>;
	count(els.map(i => i.children[0] as HTMLDivElement), lflist);
};

export { append, count, add, remove, append_list, clear_list, count_list };