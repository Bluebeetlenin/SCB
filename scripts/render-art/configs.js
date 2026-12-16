// Art to render. x and y are 0..1 from the top-left; s is the shape size as a fraction of the image height.
const stops = [[0, '#161b24'], [.55, '#1b1e36'], [1, '#2a2145']];
const glows = [[.82, .15, .45, 'rgba(111,208,232,.30)'], [.55, .95, .4, 'rgba(224,122,184,.20)'], [.1, .1, .35, 'rgba(90,82,213,.34)']];
module.exports = [
  { name: 'hero', w: 1680, h: 1080, stops, glows, shapes: [
    { t: 'cube', x: .50, y: .13, s: .17, r: [.6, .7, .1], c: '#e07ab8' }, { t: 'torus', x: .87, y: .12, s: .26, r: [1.0, .4, .2], c: '#6fd0e8' },
    { t: 'gem', x: .12, y: .14, s: .13, r: [.3, .5, .2], c: '#b48bf0' }, { t: 'sphere', x: .38, y: .20, s: .06, c: '#9b8cff' },
    { t: 'pill', x: .27, y: .09, s: .11, r: [0, 0, .6], c: '#6fd0e8' }, { t: 'pyramid', x: .46, y: .9, s: .17, r: [.2, .8, .3], c: '#6fd0e8' },
    { t: 'torus', x: .07, y: .88, s: .20, r: [1.0, -.3, .5], c: '#e07ab8' }, { t: 'gem', x: .94, y: .92, s: .10, r: [.4, .2, .5], c: '#6fd0e8' },
    { t: 'cube', x: .985, y: .62, s: .12, r: [.4, .6, .2], c: '#b48bf0' }, { t: 'sphere', x: .30, y: .93, s: .05, c: '#e07ab8' } ] },
  { name: 'hero-m', w: 780, h: 1040, stops, glows, shapes: [
    { t: 'cube', x: .80, y: .10, s: .12, r: [.6, .7, .1], c: '#e07ab8' }, { t: 'gem', x: .20, y: .06, s: .07, r: [.3, .5, .2], c: '#b48bf0' },
    { t: 'sphere', x: .93, y: .27, s: .04, c: '#9b8cff' }, { t: 'torus', x: .55, y: .035, s: .09, r: [1.0, .4, .2], c: '#6fd0e8' } ] },
  { name: 'banner', w: 2144, h: 420, stops, glows, shapes: [
    { t: 'gem', x: .09, y: .5, s: .36, r: [.3, .5, .2], c: '#b48bf0' }, { t: 'cube', x: .26, y: .48, s: .46, r: [.6, .7, .1], c: '#e07ab8' },
    { t: 'sphere', x: .38, y: .3, s: .2, c: '#9b8cff' }, { t: 'pyramid', x: .5, y: .56, s: .55, r: [.2, .8, .3], c: '#6fd0e8' },
    { t: 'torus', x: .7, y: .46, s: .78, r: [1.0, .4, .2], c: '#6fd0e8' }, { t: 'gem', x: .85, y: .68, s: .3, r: [.4, .2, .5], c: '#e07ab8' },
    { t: 'pill', x: .94, y: .35, s: .3, r: [0, 0, .6], c: '#b48bf0' } ] },
  { name: 'cta', w: 2144, h: 700, stops, glows, shapes: [
    { t: 'pyramid', x: .10, y: .52, s: .42, r: [.2, .8, .3], c: '#6fd0e8' }, { t: 'gem', x: .25, y: .22, s: .2, r: [.3, .5, .2], c: '#b48bf0' },
    { t: 'sphere', x: .2, y: .82, s: .1, c: '#e07ab8' }, { t: 'torus', x: .9, y: .4, s: .52, r: [1.0, .4, .2], c: '#e07ab8' },
    { t: 'cube', x: .78, y: .78, s: .26, r: [.6, .7, .1], c: '#6fd0e8' }, { t: 'gem', x: .975, y: .88, s: .16, r: [.4, .2, .5], c: '#b48bf0' } ] },
];
