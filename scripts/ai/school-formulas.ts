/*
 * Sixty formulas of the E8 and Matura maths courses, as a model writes them (AI-core item 1). Read by the mock script
 * (`pnpm ai:mock`: KaTeX sets each one) and by tests/ai-render.spec.ts (none shows a "$", "\", "{" or "}").
 */
export const SCHOOL_FORMULAS: string[] = [
  String.raw`\frac{1}{2} + \frac{1}{3} = \frac{5}{6}`, String.raw`2\frac{3}{4} = \frac{11}{4}`, String.raw`\frac{a}{b} : \frac{c}{d} = \frac{a \cdot d}{b \cdot c}`, String.raw`0{,}25 = \frac{1}{4} = 25\%`, String.raw`20\% \cdot 150 = 0{,}2 \cdot 150 = 30`,
  String.raw`a^m \cdot a^n = a^{m+n}`, String.raw`\left(a^m\right)^n = a^{m \cdot n}`, String.raw`a^{-n} = \frac{1}{a^n}`, String.raw`a^{\frac{m}{n}} = \sqrt[n]{a^m}`, String.raw`3{,}2 \cdot 10^{-4}`,
  String.raw`\sqrt{a \cdot b} = \sqrt{a} \cdot \sqrt{b}`, String.raw`\sqrt[3]{-27} = -3`, String.raw`\frac{1}{\sqrt{2}} = \frac{\sqrt{2}}{2}`, String.raw`\sqrt{50} = 5\sqrt{2}`, String.raw`\frac{2}{3 - \sqrt{5}} \cdot \frac{3 + \sqrt{5}}{3 + \sqrt{5}}`,
  String.raw`(a + b)^2 = a^2 + 2ab + b^2`, String.raw`(a - b)^2 = a^2 - 2ab + b^2`, String.raw`a^2 - b^2 = (a - b)(a + b)`, String.raw`a^3 + b^3 = (a + b)\left(a^2 - ab + b^2\right)`, String.raw`|x - 3| \leqslant 5`,
  String.raw`f(x) = ax + b`, String.raw`a = \frac{y_2 - y_1}{x_2 - x_1}`, String.raw`f(x) = a(x - p)^2 + q`, String.raw`\Delta = b^2 - 4ac`, String.raw`x_{1,2} = \frac{-b \pm \sqrt{\Delta}}{2a}`,
  String.raw`p = -\frac{b}{2a}, \quad q = -\frac{\Delta}{4a}`, String.raw`x_1 + x_2 = -\frac{b}{a}`, String.raw`x \in (-\infty, 2) \cup \langle 5, +\infty)`, String.raw`\begin{cases} x + y = 5 \\ 2x - y = 1 \end{cases}`, String.raw`f(x) = \begin{cases} x^2 & \text{dla } x < 0 \\ 2x & \text{dla } x \geq 0 \end{cases}`,
  String.raw`a_n = a_1 + (n - 1)r`, String.raw`S_n = \frac{a_1 + a_n}{2} \cdot n`, String.raw`a_n = a_1 \cdot q^{n-1}`, String.raw`S_n = a_1 \cdot \frac{1 - q^n}{1 - q}`, String.raw`S = \frac{a_1}{1 - q}, \quad |q| < 1`,
  String.raw`\log_a b = c \iff a^c = b`, String.raw`\log_a (x \cdot y) = \log_a x + \log_a y`, String.raw`\log_2 8 = 3`, String.raw`\sin^2 \alpha + \cos^2 \alpha = 1`, String.raw`\operatorname{tg} \alpha = \frac{\sin \alpha}{\cos \alpha}`,
  String.raw`\sin 30^\circ = \frac{1}{2}`, String.raw`\frac{a}{\sin \alpha} = \frac{b}{\sin \beta} = 2R`, String.raw`c^2 = a^2 + b^2 - 2ab \cos \gamma`, String.raw`\sin 2\alpha = 2 \sin \alpha \cos \alpha`, String.raw`a^2 + b^2 = c^2`,
  String.raw`P = \frac{a \cdot h}{2}`, String.raw`P = \frac{a^2 \sqrt{3}}{4}`, String.raw`P = \frac{(a + b) \cdot h}{2}`, String.raw`P = \pi r^2, \quad L = 2\pi r`, String.raw`V = \frac{1}{3} \pi r^2 h`,
  String.raw`V = \frac{4}{3} \pi r^3`, String.raw`\left|AB\right| = \sqrt{(x_B - x_A)^2 + (y_B - y_A)^2}`, String.raw`(x - a)^2 + (y - b)^2 = r^2`, String.raw`S = \left(\frac{x_A + x_B}{2}, \frac{y_A + y_B}{2}\right)`, String.raw`\binom{n}{k} = \frac{n!}{k!(n - k)!}`,
  String.raw`P(A) = \frac{|A|}{|\Omega|}`, String.raw`P(A \cup B) = P(A) + P(B) - P(A \cap B)`, String.raw`\bar{x} = \frac{x_1 + x_2 + \dots + x_n}{n}`, String.raw`\lim_{n \to \infty} \frac{2n + 1}{n} = 2`, String.raw`f'(x) = 3x^2 - 4x, \quad f'(2) = 4`,
];
