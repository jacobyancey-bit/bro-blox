"""The one neck every avatar shares, as radius by angle and height (tee-body space)."""
import numpy as np
from scipy import ndimage as nd
AXY = .018; NA, Z0, Z1, NZ = 72, .745, .845, 34
def _ab(P):
    d = P[:, 1] - AXY; return np.hypot(P[:, 0], d), ((np.arctan2(P[:, 0], d) + np.pi) / (2 * np.pi) * NA) % NA, (P[:, 2] - Z0) / (Z1 - Z0) * (NZ - 1)
def neck_grid(P):
    m = (P[:, 2] < Z1) & (P[:, 2] - .55 * P[:, 1] < .868) & (np.abs(P[:, 0]) < .05); r, a, b = _ab(P[m]); s = np.zeros((NA, NZ)); n = s.copy()
    np.add.at(s, (np.round(a).astype(int) % NA, np.clip(np.round(b).astype(int), 0, NZ - 1)), r); np.add.at(n, (np.round(a).astype(int) % NA, np.clip(np.round(b).astype(int), 0, NZ - 1)), 1)
    g = np.tile(s / np.maximum(n, 1), (3, 1)); k = np.tile(n > 0, (3, 1)); i = nd.distance_transform_edt(~k, sampling=(1, .5), return_indices=True)[1]
    return nd.gaussian_filter(g[tuple(i)], (1.2, 1.2))[NA:2 * NA]
def neck_polar(P, g):
    r, a, b = _ab(P); return r, nd.map_coordinates(g, [a, np.clip(b, 0, NZ - 1)], order=1, mode='grid-wrap'), a
def neck_normal(P):
    """One smooth set of normals for all neck skin, so the join between head and body cannot be seen."""
    d = np.stack([P[:, 0], P[:, 1] - AXY, np.zeros(len(P))], 1); d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-6); d[:, 2] = .12 + .5 * np.clip((.815 - P[:, 2]) / .035, 0, 1); return d / np.linalg.norm(d, axis=1, keepdims=True)
