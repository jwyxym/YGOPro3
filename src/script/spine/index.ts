import type { Application } from 'pixi.js';
import type { Spine as SpineV8 } from '@esotericsoftware/spine-pixi-v8';
import mainGame from '@/script/game';
import Card, { TYPE } from '@/script/card';
import { Spine as Spine_Resource } from '@/script/invoke';
import { KEYS } from '@/script/constant';
import './spine.scss';

class Spine {
	host ?: HTMLDivElement;
	app ?: Application;
	monster ?: SpineV8;
	info ?: HTMLDivElement;
	generation : number = 0;
	finish ?: (() => void);
	resize ?: ResizeObserver;

	mount = (parent : HTMLElement, fullscreen : boolean = false) : void => {
		if (__SPINE__) {
			if (!mainGame.get.system(KEYS.SETTING_CHK_SPINE))
				return;
			this.destroy();
			const host : HTMLDivElement = document.createElement('div');
			host.className = 'ygopro3__summon-spine';
			host.classList.toggle('is-fullscreen', fullscreen);
			host.setAttribute('aria-hidden', 'true');
			Object.assign(host.style, {
				position: fullscreen ? 'fixed' : 'absolute', inset: '0', pointerEvents: 'none',
				zIndex: fullscreen ? '2147483647' : '5', overflow: 'hidden',
			});
			parent.appendChild(host);
			this.host = host;
		}
	};

	play = async (code : number, loop : boolean = false) : Promise<void> => {
		if (!this.host || !code) return;
		this.finish?.();
		const generation : number = ++ this.generation;
		let timer : ReturnType<typeof setTimeout> | undefined;
		let settle : () => void = () : void => {};
		const done : Promise<void> = new Promise<void>((resolve : () => void) : void => {
			settle = resolve;
		});
		const finish : () => void = () : void => {
			if (timer !== undefined) clearTimeout(timer);
			if (this.finish === finish) {
				this.generation ++;
				this.resize?.disconnect();
				this.resize = undefined;
				this.monster?.destroy();
				this.monster = undefined;
				this.info?.remove();
				this.info = undefined;
				this.host?.classList.remove('is-playing');
				this.app?.stop();
				if (this.app) this.app.canvas.style.visibility = 'hidden';
				this.finish = undefined;
			}
			settle();
		};
		this.finish = finish;
		if (!loop) timer = setTimeout(finish, 12000);
		this.render(code, generation, finish, loop).catch(finish);
		await done;
	};

	render = async (code : number, generation : number, finish : () => void, loop : boolean) : Promise<void> => {
		const current : () => boolean = () : boolean => generation === this.generation && this.host !== undefined;
		const resource : Spine_Resource | undefined = await mainGame.get.spine(code);
		if (!current() || !resource) { finish(); return; }
		const pixi = await import('pixi.js');
		const runtime = await import('@esotericsoftware/spine-pixi-v8');
		if (!current()) return;
		if (!this.app) {
			const app : Application = new pixi.Application();
			try {
				await app.init({ width: this.host!.clientWidth, height: this.host!.clientHeight,
					backgroundAlpha: 0, antialias: true, autoDensity: true,
					resolution: Math.min(window.devicePixelRatio || 1, 2), preference: 'webgl' });
			} catch (e) {
				console.error(e)
			}
			if (!current()) { app.destroy(true); return; }
			app.canvas.style.pointerEvents = 'none';
			this.host!.appendChild(app.canvas);
			this.app = app;
		}

		const skeleton : string = resource.skeleton;
		const atlas : string = resource.atlas;
		await pixi.Assets.load([
			{ src : resource.skeleton },
			{ src : resource.atlas, data : { images : resource.img ?? {} } },
		]);
		if (!current()) return;
		const monster : SpineV8 = runtime.Spine.from({ skeleton, atlas });
		this.monster = monster;
		this.app.stage.addChild(monster);
		const animation : string | undefined = resource.animation ?? monster.skeleton.data.animations[0]?.name;
		if (!animation || !monster.skeleton.data.findAnimation(animation)) { finish(); return; }
		const data : SpineV8['skeleton']['data'] = monster.skeleton.data;
		const layout : () => void = () : void => {
			if (!this.host || !this.app) return;
			const width : number = Math.max(this.host.clientWidth, 1);
			const height : number = Math.max(this.host.clientHeight, 1);
			this.app.renderer.resize(width, height);
			const scale : number = Math.min(width * 0.75 / Math.max(data.width, 1), height * 0.8 / Math.max(data.height, 1));
			monster.scale.set(scale);
			monster.position.set(width / 2 - (data.x + data.width / 2) * scale,
				height / 2 + (data.y + data.height / 2) * scale);
		};
		this.resize = new ResizeObserver(layout);
		this.resize.observe(this.host!);
		layout();
		this.app.canvas.style.visibility = 'visible';
		this.app.start();
		this.host?.classList.add('is-playing');
		this.show_info(code);
		monster.state.setAnimation(0, animation, loop);
		if (!loop)
			monster.state.addListener({ complete: () : void => { queueMicrotask(finish); } });
	};

	show_info = (code : number) : void => {
		if (!this.host) return;
		const card : Card = mainGame.get.card(code);
		if (card === mainGame.unknown || !card.is_monster()) return;
		this.info?.remove();
		const info : HTMLDivElement = document.createElement('div');
		info.className = 'ygopro3__summon-info';
		const name : HTMLDivElement = document.createElement('div');
		name.className = 'ygopro3__summon-info__name';
		name.textContent = card.name;
		const details : HTMLDivElement = document.createElement('div');
		details.className = 'ygopro3__summon-info__details';
		const level : HTMLDivElement = document.createElement('div');
		level.className = 'ygopro3__summon-info__level';
		if (card.is_link()) {
			level.classList.add('is-link');
			level.textContent = `LINK-${card.level}`;
		} else if (card.level > 0) {
			const rank : boolean = !!(card.type & TYPE.XYZ);
			const icon : string | undefined = mainGame.get.textures(KEYS.INFO, rank ? KEYS.RANK : KEYS.LEVEL) as string | undefined;
			level.classList.toggle('is-rank', rank);
			for (let i : number = 0; i < Math.min(card.level, 13); i ++) {
				if (icon) {
					const star : HTMLImageElement = document.createElement('img');
					star.src = icon;
					star.alt = '';
					level.appendChild(star);
				} else {
					const star : HTMLSpanElement = document.createElement('span');
					star.textContent = '★';
					level.appendChild(star);
				}
			}
		}
		const stats : HTMLDivElement = document.createElement('div');
		stats.className = 'ygopro3__summon-info__stats';
		stats.textContent = `ATK ${card.atk < 0 ? '?' : card.atk}${card.is_link() ? '' : `  /  DEF ${card.def < 0 ? '?' : card.def}`}`;
		details.append(level, stats);
		info.append(name, details);
		this.host.appendChild(info);
		this.info = info;
	};

	destroy = () : void => {
		if (__SPINE__) {
			this.finish?.();
			this.generation ++;
			this.resize?.disconnect();
			this.resize = undefined;
			this.app?.destroy(true, { children: true });
			this.app = undefined;
			this.monster = undefined;
			this.host?.remove();
			this.host = undefined;
		}
	};
};

export { Spine };