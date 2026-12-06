import {visibleActionCount} from './Toolbar';

// The grid toolbar has 7 collapsible actions plus 2 fixed ones (vision
// simulation and "More"); each takes a 28px button and a 2px gap.
describe('visibleActionCount', () => {
  it('shows every action when the row is wide enough', () => {
    expect(visibleActionCount(268, 7)).toBe(7);
    expect(visibleActionCount(1440, 7)).toBe(7);
  });

  it('moves the actions that do not fit into the More menu', () => {
    // One pixel short of nine buttons.
    expect(visibleActionCount(267, 7)).toBe(6);
    // 208px minimum frame: seven buttons, two of them fixed.
    expect(visibleActionCount(208, 7)).toBe(5);
  });

  it('always leaves room for the two fixed actions', () => {
    expect(visibleActionCount(58, 7)).toBe(0);
    expect(visibleActionCount(0, 7)).toBe(0);
  });
});
